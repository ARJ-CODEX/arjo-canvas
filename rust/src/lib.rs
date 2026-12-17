//! ARJO Canvas Rust core by A.R.J.
//! Scanline flood fill with the exact tolerance semantics of the
//! JavaScript reference in core.js. The JavaScript implementation
//! remains the fallback whenever this module cannot load.

/// Allocate space for `n` bytes. Returns null on failure.
#[no_mangle]
pub extern "C" fn alloc_u8(n: usize) -> *mut u8 {
    if n == 0 || n > (1usize << 31) {
        return std::ptr::null_mut();
    }
    let mut buf: Vec<u8> = Vec::with_capacity(n);
    let ptr = buf.as_mut_ptr();
    std::mem::forget(buf);
    ptr
}

/// Free a buffer created by `alloc_u8` with the same length.
#[no_mangle]
pub unsafe extern "C" fn dealloc_u8(ptr: *mut u8, n: usize) {
    if !ptr.is_null() && n > 0 {
        drop(Vec::from_raw_parts(ptr, 0, n));
    }
}

/// Flood-fill the RGBA buffer in place. Returns the number of changed
/// pixels, or u32::MAX on invalid input so the caller can fall back.
#[no_mangle]
pub unsafe extern "C" fn flood_fill(
    pixels: *mut u8,
    width: usize,
    height: usize,
    start_x: i32,
    start_y: i32,
    fill_r: u8,
    fill_g: u8,
    fill_b: u8,
    fill_a: u8,
    tolerance: u8,
) -> u32 {
    if pixels.is_null() || width == 0 || height == 0 {
        return u32::MAX;
    }
    if width > 16384 || height > 16384 || width.checked_mul(height).is_none() {
        return u32::MAX;
    }
    if start_x < 0 || start_y < 0 || start_x as usize >= width || start_y as usize >= height {
        return 0;
    }
    let total = width * height;
    let pixels = std::slice::from_raw_parts_mut(pixels, total * 4);
    let start = (start_y as usize * width + start_x as usize) * 4;
    let target = [pixels[start], pixels[start + 1], pixels[start + 2], pixels[start + 3]];
    let fill = [fill_r, fill_g, fill_b, fill_a];
    if target == fill {
        return 0;
    }
    let tol = tolerance as i32;
    let matches = |pixels: &[u8], index: usize| -> bool {
        (pixels[index] as i32 - target[0] as i32).abs() <= tol
            && (pixels[index + 1] as i32 - target[1] as i32).abs() <= tol
            && (pixels[index + 2] as i32 - target[2] as i32).abs() <= tol
            && (pixels[index + 3] as i32 - target[3] as i32).abs() <= tol
    };
    let mut visited = vec![false; total];
    let mut stack: Vec<(usize, usize)> = vec![(start_x as usize, start_y as usize)];
    let mut changed: u32 = 0;
    while let Some((seed_x, y)) = stack.pop() {
        // Exact scan semantics of the JavaScript reference.
        let mut xi = seed_x as i32;
        while xi >= 0
            && !visited[y * width + xi as usize]
            && matches(pixels, (y * width + xi as usize) * 4)
        {
            xi -= 1;
        }
        xi += 1;
        let mut x = xi as usize;
        let mut span_up = false;
        let mut span_down = false;
        while x < width && !visited[y * width + x] && matches(pixels, (y * width + x) * 4) {
            let index = (y * width + x) * 4;
            pixels[index] = fill[0];
            pixels[index + 1] = fill[1];
            pixels[index + 2] = fill[2];
            pixels[index + 3] = fill[3];
            visited[y * width + x] = true;
            changed += 1;
            if y > 0 {
                let up = !visited[(y - 1) * width + x]
                    && matches(pixels, ((y - 1) * width + x) * 4);
                if up && !span_up {
                    stack.push((x, y - 1));
                    span_up = true;
                } else if !up {
                    span_up = false;
                }
            }
            if y + 1 < height {
                let down = !visited[(y + 1) * width + x]
                    && matches(pixels, ((y + 1) * width + x) * 4);
                if down && !span_down {
                    stack.push((x, y + 1));
                    span_down = true;
                } else if !down {
                    span_down = false;
                }
            }
            x += 1;
        }
    }
    changed
}

#[cfg(test)]
mod tests {
    #[test]
    fn fills_uniform() {
        let mut pixels = vec![255u8, 255, 255, 255].repeat(16);
        let changed = unsafe {
            super::flood_fill(pixels.as_mut_ptr(), 4, 4, 0, 0, 255, 0, 0, 255, 0)
        };
        assert_eq!(changed, 16);
        assert_eq!(&pixels[0..4], &[255, 0, 0, 255]);
    }
}
