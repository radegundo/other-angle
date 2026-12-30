//! Buffers belong to this worker's instance. JS fills the exposed slices synchronously,
//! and copies output before another method can reallocate memory. No raw pointer inputs.
use super::*;
use std::cell::RefCell;
struct Worker {
    analyzer: Analyzer,
    input: Vec<f32>,
    packet: [u8; BYTES],
    output: Vec<f32>,
}
thread_local! {
    static DATA: RefCell<Worker> = RefCell::new(Worker {
        analyzer: Analyzer::default(), input:Vec::new(), packet:[0;BYTES], output:Vec::new()
    });
}

#[no_mangle]
pub extern "C" fn source(samples: usize) -> *mut f32 {
    if !(QUERY..=5 * 60 * RATE).contains(&samples) {
        return std::ptr::null_mut();
    }
    DATA.with_borrow_mut(|w| {
        w.input.resize(samples, 0.);
        w.input.as_mut_ptr()
    })
}
#[no_mangle]
pub extern "C" fn request() -> *mut u8 {
    DATA.with_borrow_mut(|w| w.packet.as_mut_ptr())
}
#[no_mangle]
pub extern "C" fn encode() -> bool {
    DATA.with_borrow_mut(|w| {
        w.packet.fill(0);
        let Ok(packet) = w.analyzer.packet(&w.input) else {
            return false;
        };
        w.packet = packet;
        true
    })
}
#[no_mangle]
pub extern "C" fn valid() -> bool {
    DATA.with_borrow(|w| Query::parse(&w.packet).is_ok())
}
#[no_mangle]
pub extern "C" fn scan() -> usize {
    DATA.with_borrow_mut(|w| {
        w.output.clear();
        let (Ok(q), Ok(index)) = (Query::parse(&w.packet), w.analyzer.index(&w.input)) else {
            return 0;
        };
        w.output = q.scan(&index);
        w.output.len()
    })
}
#[no_mangle]
pub extern "C" fn scores() -> *const f32 {
    DATA.with_borrow(|w| w.output.as_ptr())
}
