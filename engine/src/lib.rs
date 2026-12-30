//! OAF1. Only sound is compared. Each frame describes local changes in the spectrum.
//! All time coordinates are starts of complete five-second windows.
use std::f64::consts::TAU;

#[cfg(target_arch = "wasm32")]
mod wasm;
pub const RATE: usize = 8_000;
pub const QUERY: usize = RATE * 5;
pub const STEP: usize = 160;
pub const MIN_SCORE: f32 = 0.25;
pub const MIN_LEAD: f32 = 0.07;
const N: usize = 512;
const BANDS: usize = 32;
const TRIM: usize = 12;
const FRAMES: usize = (QUERY - N) / STEP + 1 - 2 * TRIM;
const HEADER: [u8; 8] = [b'O', b'A', b'F', b'1', FRAMES as u8, 0, BANDS as u8, 0];
pub const BYTES: usize = 8 + FRAMES * BANDS;

type Filter = Vec<(usize, f64)>;

pub struct Analyzer {
    window: [f32; N],
    twiddle: [(f64, f64); N / 2],
    filters: [Filter; BANDS],
}

impl Default for Analyzer {
    fn default() -> Self {
        let edges: [f64; BANDS + 2] = std::array::from_fn(|i| {
            850. * (4450_f64 / 850.).powf(i as f64 / (BANDS + 1) as f64) - 700.
        });
        Self {
            window: std::array::from_fn(|i| {
                (0.5 - 0.5 * (TAU * i as f64 / (N - 1) as f64).cos()) as f32
            }),
            twiddle: std::array::from_fn(|i| {
                let v = TAU * i as f64 / N as f64;
                (v.cos(), -v.sin())
            }),
            filters: std::array::from_fn(|k| {
                let (lo, mid, hi) = (edges[k], edges[k + 1], edges[k + 2]);
                let mut weights = Vec::new();
                let mut sum = 0.;
                for i in 0..=N / 2 {
                    let hz = (i * RATE) as f64 / N as f64;
                    let w = ((hz - lo) / (mid - lo)).min((hi - hz) / (hi - mid));
                    if w > 0. {
                        weights.push((i, w));
                        sum += w;
                    }
                }
                for v in &mut weights {
                    v.1 /= sum;
                }
                weights
            }),
        }
    }
}

impl Analyzer {
    fn spectrum(&self, frame: &[f32]) -> [f64; BANDS] {
        let mut re = [0.; N];
        let mut im = [0.; N];
        for (i, &v) in frame.iter().enumerate() {
            re[i.reverse_bits() >> (usize::BITS - N.ilog2())] = v as f64 * self.window[i] as f64;
        }
        let mut half = 1;
        while half < N {
            let stride = N / (half * 2);
            for j in (0..N).step_by(2 * half) {
                for i in j..j + half {
                    let u = i + half;
                    let (c, s) = self.twiddle[(i - j) * stride];
                    let dr = re[u] * c - im[u] * s;
                    let di = re[u] * s + im[u] * c;
                    re[u] = re[i] - dr;
                    im[u] = im[i] - di;
                    re[i] += dr;
                    im[i] += di;
                }
            }
            half *= 2;
        }
        let power: [f64; N / 2 + 1] = std::array::from_fn(|i| re[i] * re[i] + im[i] * im[i]);
        std::array::from_fn(|k| {
            self.filters[k]
                .iter()
                .map(|&(i, w)| w * power[i])
                .sum::<f64>()
                .max(1e-10)
                .ln()
        })
    }

    fn features(&self, pcm: &[f32]) -> Vec<u8> {
        let logs: Vec<_> = pcm
            .windows(N)
            .step_by(STEP)
            .map(|p| self.spectrum(p))
            .collect();
        let mut out = Vec::with_capacity(logs.len() * BANDS);
        for t in 0..logs.len() {
            let mut row = [0.; BANDS];
            let mut norm = 0.;
            for (k, r) in row.iter_mut().enumerate() {
                let (mut short, mut long) = (0., 0.);
                for i in 0..=2 * TRIM {
                    let x = logs[(t + i).saturating_sub(TRIM).min(logs.len() - 1)][k];
                    if i.abs_diff(TRIM) <= 1 {
                        short += x;
                    }
                    long += x;
                }
                *r = short / 3. - long / 25.;
                norm += *r * *r;
            }
            let scale = norm.sqrt().max(0.35);
            // JS Math.round ties towards +infinity, including for negative values.
            out.extend(row.map(|v| (127. * v / scale + 0.5).floor() as i8 as u8));
        }
        out
    }

    pub fn packet(&self, pcm: &[f32]) -> Result<[u8; BYTES], &'static str> {
        if pcm.len() != QUERY || !pcm.iter().all(|x| x.is_finite()) {
            return Err("invalid query samples");
        }
        let mut out = [0; BYTES];
        let features = self.features(pcm);
        out[..8].copy_from_slice(&HEADER);
        out[8..].copy_from_slice(&features[TRIM * BANDS..features.len() - TRIM * BANDS]);
        Query::parse(&out)?;
        Ok(out)
    }

    pub fn index(&self, pcm: &[f32]) -> Result<Index, &'static str> {
        if pcm.len() < QUERY || !pcm.iter().all(|x| x.is_finite()) {
            return Err("invalid recording samples");
        }
        Ok(Index {
            frames: normalize(&self.features(pcm)).0,
            starts: (pcm.len() - QUERY) / STEP + 1,
        })
    }
}

fn normalize(data: &[u8]) -> (Vec<f32>, usize) {
    let mut unit = vec![0.; data.len()];
    let mut live = 0;
    for (row, z) in data.chunks_exact(BANDS).zip(unit.chunks_exact_mut(BANDS)) {
        let norm = row
            .iter()
            .map(|x| (*x as i8 as f64).powi(2))
            .sum::<f64>()
            .sqrt();
        if norm < 25. {
            continue;
        }
        live += 1;
        for (v, &x) in z.iter_mut().zip(row) {
            *v = (x as i8 as f64 / norm) as f32;
        }
    }
    (unit, live)
}

pub struct Query(Vec<f32>);
pub struct Index {
    frames: Vec<f32>,
    starts: usize,
}

impl Query {
    pub fn parse(packet: &[u8]) -> Result<Self, &'static str> {
        if packet.len() != BYTES || packet[..8] != HEADER {
            return Err("invalid OAF1 request");
        }
        let (values, live) = normalize(&packet[8..]);
        if live < FRAMES / 2 {
            return Err("choose a section with more sound changes");
        }
        Ok(Self(values))
    }

    pub fn scan(&self, index: &Index) -> Vec<f32> {
        let x = &index.frames[TRIM * BANDS..];
        (0..index.starts)
            .map(|i| {
                let start = i * BANDS;
                let block = &x[start..start + self.0.len()];
                // Independent partial sums keep vectorization possible without fast-math.
                let mut acc = [0_f32; 8];
                for (q, v) in self.0.chunks_exact(8).zip(block.chunks_exact(8)) {
                    for j in 0..8 {
                        acc[j] += q[j] * v[j];
                    }
                }
                acc.iter().sum::<f32>() / FRAMES as f32
            })
            .collect()
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Peak {
    pub frame: usize,
    pub score: f32,
}

pub fn peaks(scores: &[f32]) -> Option<(Peak, Option<Peak>)> {
    let highest = |exclude: Option<usize>| {
        scores
            .iter()
            .enumerate()
            .filter(|(i, v)| v.is_finite() && exclude.is_none_or(|skip| i.abs_diff(skip) > 25))
            .map(|(frame, &score)| Peak { frame, score })
            .reduce(|a, b| if a.score >= b.score { a } else { b })
    };
    let best = highest(None)?;
    Some((best, highest(Some(best.frame))))
}

pub fn decision(score: f32, runner: Option<f32>) -> &'static str {
    if !score.is_finite() || score < MIN_SCORE {
        "absent"
    } else if runner.is_some_and(|x| score - x < MIN_LEAD) {
        "ambiguous"
    } else {
        "found"
    }
}
