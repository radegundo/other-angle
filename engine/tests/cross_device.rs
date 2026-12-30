use other_angle::*;
fn pcm(bytes: &[u8]) -> Vec<f32> {
    bytes
        .chunks_exact(2)
        .map(|b| i16::from_le_bytes([b[0], b[1]]) as f32 / 32768.)
        .collect()
}
const REQUEST: &[u8] = include_bytes!("../vectors/seed.angle");
const SEED: &[u8] = include_bytes!("../vectors/seed.pcm");

#[test]
fn format_and_offset_match_reference() {
    let engine = Analyzer::default();
    let pkt = engine.packet(&pcm(SEED)).unwrap();
    assert_eq!(pkt.len(), 7144);
    assert_eq!(&pkt, REQUEST);
    let idx = engine
        .index(&pcm(include_bytes!("../vectors/target.pcm")))
        .unwrap();
    let results = Query::parse(REQUEST).unwrap().scan(&idx);
    assert_eq!(results.len(), 251);
    let (a, b) = peaks(&results).unwrap();
    assert_eq!(a.frame, 120);
    assert!((a.score - 0.782785).abs() < 0.00001);
    assert_eq!(decision(a.score, b.map(|x| x.score)), "found");
}

#[test]
fn handle_edges_and_repetition() {
    let e = Analyzer::default();
    let q = Query::parse(REQUEST).unwrap();
    let s = pcm(SEED);
    let at = |samples: &[f32]| peaks(&q.scan(&e.index(samples).unwrap())).unwrap();
    let (one, other) = at(&s);
    assert_eq!((one.frame, other), (0, None));
    assert!(one.score > 0.999);
    let mut dup = s.clone();
    dup.extend([0.; RATE]);
    dup.extend(&s);
    let (first, second) = at(&dup);
    assert_eq!(
        decision(first.score, Some(second.unwrap().score)),
        "ambiguous"
    );
    assert_eq!(first.frame.abs_diff(second.unwrap().frame), 300);
    let mut late = vec![0.; RATE];
    late.extend(&s);
    assert_eq!(at(&late).0.frame, 50);
    assert_eq!(decision(at(&vec![0.; QUERY]).0.score, None), "absent");
}

#[test]
fn refuse_invalid_and_quiet_audio() {
    let e = Analyzer::default();
    assert!(e.packet(&[]).is_err());
    assert!(e.index(&vec![0.; QUERY - 1]).is_err());
    assert!(e.packet(&vec![f32::NAN; QUERY]).is_err());
    assert!(e.packet(&vec![0.; QUERY]).is_err());
    assert!(Query::parse(&[]).is_err());
    let mut bad = REQUEST.to_vec();
    bad[4] ^= 1;
    assert!(Query::parse(&bad).is_err());
    assert!(peaks(&[]).is_none());
}
#[test]
fn distinguish_adjacent_frames_and_independent_peaks() {
    let mut s = vec![0.; 27];
    s[0] = 0.5;
    s[25] = 0.49;
    s[26] = 0.4;
    assert_eq!(peaks(&s).unwrap().1.unwrap().frame, 26);
    assert_eq!(decision(0.24, None), "absent");
    assert_eq!(decision(0.25, Some(0.22)), "ambiguous");
    assert_eq!(decision(0.25, Some(0.15)), "found");
}
