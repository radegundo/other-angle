//! An offline benchmark adapter. Read the corpus once. Return only peak locations and scores.
use other_angle::{decision, peaks, Analyzer, Index, Peak, Query, QUERY, RATE};
use std::io::{self, Read};

fn samples(input: &mut impl Read, length: usize) -> io::Result<Vec<f32>> {
    let mut buffer = vec![0u8; length * 4];
    input.read_exact(&mut buffer)?;
    Ok(buffer
        .chunks_exact(4)
        .map(|p| f32::from_le_bytes(p.try_into().unwrap()))
        .collect())
}

fn main() -> io::Result<()> {
    let mut stdin = io::stdin().lock();
    let mut count = [0u8; 4];
    stdin.read_exact(&mut count)?;
    let n = u32::from_le_bytes(count) as usize;
    assert!((3..=1024).contains(&n));
    let a = Analyzer::default();
    let mut targets: Vec<Index> = Vec::with_capacity(n);
    for _ in 0..n {
        targets.push(a.index(&samples(&mut stdin, 10 * RATE)?).unwrap());
    }
    for _ in 0..n {
        let packet = a
            .packet(&samples(&mut stdin, QUERY)?)
            .expect("invalid benchmark query");
        let q = Query::parse(&packet).unwrap();
        let mut results: Vec<(usize, Peak)> = Vec::new();
        for (i, t) in targets.iter().enumerate() {
            let (best, runner) = peaks(&q.scan(t)).unwrap();
            results.push((i, best));
            if let Some(p) = runner {
                results.push((i, p));
            }
        }
        results.sort_by(|a, b| b.1.score.total_cmp(&a.1.score));
        // These are already independent peaks. For the withheld test the caller
        // removes *every* peak from the true recording, then takes the best two.
        for (i, p) in results.iter().take(4) {
            print!("{} {} {:.9} ", i, p.frame, p.score);
        }
        println!("{}", decision(results[0].1.score, Some(results[1].1.score)));
    }
    Ok(())
}
