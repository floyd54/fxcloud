//! Capture dates of photos and videos, for the timeline.
//!
//! The timeline groups media by the day it was *taken*, not the day it
//! arrived: photos carry their capture time in EXIF, MP4/MOV files in
//! their container metadata. The result is deliberately zone-less - an
//! EXIF timestamp is the camera's local wall time, and its date part is
//! exactly the day the photographer means; restamping it into UTC would
//! move late-evening shots into the next day. So everything here returns
//! a naive `YYYY-MM-DDTHH:MM:SS` string and the timeline groups by its
//! first ten characters.
//!
//! The readers work on a `Read + Seek` handle and touch only the few
//! kilobytes a header needs (the MP4 walker seeks past boxes instead of
//! reading them). This runs against full blobs at listing time, once per
//! row - `files.date_checked` remembers the probe.

use std::io::{Read, Seek, SeekFrom};

use chrono::{DateTime, NaiveDateTime};

/// The capture timestamp of one media file: EXIF first (JPEG/TIFF/HEIF),
/// then the MP4/MOV metadata. `None` when neither side carries a date -
/// the row then stays on its modification date.
pub fn capture_date<R: Read + Seek>(reader: &mut R) -> Option<String> {
    exif_date(reader).or_else(|| mp4_date(reader))
}

/// EXIF `DateTimeOriginal`, falling back through `DateTimeDigitized` to
/// `DateTime` (the file's own save date - better than nothing, but only
/// third choice). Scans the whole field map rather than one IFD: which
/// directory kamadak files these under is its business, the tag is
/// unambiguous.
fn exif_date<R: Read + Seek>(reader: &mut R) -> Option<String> {
    let mut buf = std::io::BufReader::new(&mut *reader);
    let exif = exif::Reader::new().read_from_container(&mut buf).ok()?;
    for tag in [
        exif::Tag::DateTimeOriginal,
        exif::Tag::DateTimeDigitized,
        exif::Tag::DateTime,
    ] {
        for field in exif.fields().filter(|f| f.tag == tag) {
            if let exif::Value::Ascii(ref v) = field.value {
                for s in v {
                    if let Some(naive) = exif_datetime(&String::from_utf8_lossy(s)) {
                        return Some(naive);
                    }
                }
            }
        }
    }
    None
}

/// EXIF's ASCII date format ("2026:06:14 18:23:05", occasionally with a
/// sub-second tail) as a naive ISO stamp. Unparseable input is a `None`,
/// never a wrong date.
fn exif_datetime(s: &str) -> Option<String> {
    let s = s.trim().trim_end_matches('\0').trim();
    NaiveDateTime::parse_from_str(s, "%Y:%m:%d %H:%M:%S")
        .ok()
        .or_else(|| {
            s.get(..19)
                .and_then(|h| NaiveDateTime::parse_from_str(h, "%Y:%m:%d %H:%M:%S").ok())
        })
        .map(|d| d.format("%Y-%m-%dT%H:%M:%S").to_string())
}

/// The capture date a file *name* carries. Many cameras and phones name
/// their media after the moment of capture (`20261111_151330.mp4`,
/// `IMG_20261111_151330.jpg`, `VID_...`), and for an encrypted row that
/// name is the one date hint outside the ciphertext: videos especially
/// reach the timeline with no EXIF at all (field report: a folder where
/// every video sat under its upload day). Less trustworthy than EXIF or
/// a container date, so it is their fallback - the same naive wall time
/// shape the timeline groups by. A date-shaped number that is not a
/// date (month 56 in a serial number) validates away.
pub fn name_date(name: &str) -> Option<String> {
    let bytes = name.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if !bytes[i].is_ascii_digit() {
            i += 1;
            continue;
        }
        let start = i;
        while i < bytes.len() && bytes[i].is_ascii_digit() {
            i += 1;
        }
        // Exactly eight digits: a date, not a number that happens to
        // contain one.
        if i - start != 8 {
            continue;
        }
        let date = &name[start..i];
        let (y, mo, d): (i32, u32, u32) =
            match (date[0..4].parse(), date[4..6].parse(), date[6..8].parse()) {
                (Ok(y), Ok(mo), Ok(d)) => (y, mo, d),
                _ => continue,
            };
        // The time may follow as `[_-]HHMMSS` - a burst shot's
        // `IMG_20261111_151330_2.jpg` still reads its second.
        let (mut h, mut mi, mut s) = (0u32, 0u32, 0u32);
        if i + 7 <= bytes.len() && (bytes[i] == b'_' || bytes[i] == b'-') {
            let t = &name[i + 1..i + 7];
            if t.bytes().all(|b| b.is_ascii_digit()) {
                if let (Ok(th), Ok(tm), Ok(ts)) =
                    (t[0..2].parse(), t[2..4].parse(), t[4..6].parse())
                {
                    if th < 24 && tm < 60 && ts < 60 {
                        h = th;
                        mi = tm;
                        s = ts;
                    }
                }
                i += 7;
            }
        }
        if let (Some(date), Some(time)) = (
            chrono::NaiveDate::from_ymd_opt(y, mo, d),
            chrono::NaiveTime::from_hms_opt(h, mi, s),
        ) {
            return Some(date.and_time(time).format("%Y-%m-%dT%H:%M:%S").to_string());
        }
    }
    None
}

/// An ISO 8601 stamp (the `©day` format: local wall time with its
/// offset) as a naive wall time. The offset is dropped on purpose - see
/// the module docs.
pub fn iso_naive(s: &str) -> Option<String> {
    let s = s.trim().trim_end_matches('\0').trim();
    if let Ok(dt) = s.parse::<DateTime<chrono::FixedOffset>>() {
        return Some(dt.naive_local().format("%Y-%m-%dT%H:%M:%S").to_string());
    }
    NaiveDateTime::parse_from_str(s, "%Y-%m-%dT%H:%M:%S")
        .ok()
        .or_else(|| {
            s.get(..19)
                .and_then(|h| NaiveDateTime::parse_from_str(h, "%Y-%m-%dT%H:%M:%S").ok())
        })
        .map(|d| d.format("%Y-%m-%dT%H:%M:%S").to_string())
}

/// One ISO-BMFF box header at `at` as (kind, payload start, box end).
/// Both extended sizes are honoured; a malformed header ends the walk
/// (`None`) instead of guessing.
fn read_box<R: Read + Seek>(r: &mut R, at: u64, end: u64) -> Option<([u8; 4], u64, u64)> {
    if at + 8 > end {
        return None;
    }
    r.seek(SeekFrom::Start(at)).ok()?;
    let mut head = [0u8; 8];
    r.read_exact(&mut head).ok()?;
    let mut size = u32::from_be_bytes(head[..4].try_into().ok()?) as u64;
    let kind = [head[4], head[5], head[6], head[7]];
    let mut payload = at + 8;
    if size == 1 {
        let mut big = [0u8; 8];
        r.read_exact(&mut big).ok()?;
        size = u64::from_be_bytes(big);
        payload = at + 16;
    } else if size == 0 {
        size = end - at;
    }
    if size < payload - at {
        return None;
    }
    let box_end = (at + size).min(end);
    if box_end <= payload {
        return None;
    }
    Some((kind, payload, box_end))
}

/// The first box of one of `want`'s kinds in `[at, end)`, walked by box
/// size - a multi-gigabyte `mdat` is stepped over, not read.
fn find_box<R: Read + Seek>(
    r: &mut R,
    at: u64,
    end: u64,
    want: &[&[u8; 4]],
) -> Option<([u8; 4], u64, u64)> {
    let mut pos = at;
    while pos < end {
        let (kind, payload, box_end) = read_box(r, pos, end)?;
        if want.iter().any(|k| **k == kind) {
            return Some((kind, payload, box_end));
        }
        pos = box_end;
    }
    None
}

/// The capture date of an MP4/MOV/3GP file: the `©day` item when the
/// recorder wrote one (an ISO stamp - the wall time as filmed), else the
/// `mvhd` creation time (seconds since 1904 in UTC - the best date the
/// container offers when nobody filled in `©day`).
fn mp4_date<R: Read + Seek>(reader: &mut R) -> Option<String> {
    const DAY: [u8; 4] = [0xa9, b'd', b'a', b'y'];
    let end = reader.seek(SeekFrom::End(0)).ok()?;
    let (_, moov, moov_end) = find_box(reader, 0, end, &[b"moov"])?;
    if let Some((_, udta, udta_end)) = find_box(reader, moov, moov_end, &[b"udta"]) {
        // ISO: udta > meta (version/flags first) > ilst > ©day > data,
        // where the data box carries the stamp behind 8 header bytes.
        if let Some((_, meta, meta_end)) = find_box(reader, udta, udta_end, &[b"meta"]) {
            if let Some((_, ilst, ilst_end)) = find_box(reader, meta + 4, meta_end, &[b"ilst"]) {
                if let Some(day) = ilst_day(reader, ilst, ilst_end) {
                    return Some(day);
                }
            }
        }
        // 3GP: udta > ©day > text.
        if let Some((_, day, day_end)) = find_box(reader, udta, udta_end, &[&DAY]) {
            if let Some(text) = read_text(reader, day, day_end) {
                if let Some(naive) = iso_naive(&text) {
                    return Some(naive);
                }
            }
        }
    }
    let (_, mvhd, mvhd_end) = find_box(reader, moov, moov_end, &[b"mvhd"])?;
    mvhd_date(reader, mvhd, mvhd_end)
}

/// The `©day` item inside an `ilst`, unwrapped to its text.
fn ilst_day<R: Read + Seek>(r: &mut R, ilst: u64, ilst_end: u64) -> Option<String> {
    const DAY: [u8; 4] = [0xa9, b'd', b'a', b'y'];
    let (_, item, item_end) = find_box(r, ilst, ilst_end, &[&DAY])?;
    let (_, data, data_end) = find_box(r, item, item_end, &[b"data"])?;
    // data: 4 bytes type + 4 bytes locale, then the UTF-8 stamp.
    let text = read_text(r, data + 8, data_end)?;
    iso_naive(&text)
}

fn read_text<R: Read + Seek>(r: &mut R, at: u64, end: u64) -> Option<String> {
    let len = end.saturating_sub(at).min(64) as usize;
    if len == 0 {
        return None;
    }
    let mut buf = vec![0u8; len];
    r.seek(SeekFrom::Start(at)).ok()?;
    r.read_exact(&mut buf).ok()?;
    Some(String::from_utf8_lossy(&buf).into_owned())
}

/// The `mvhd` creation time: version 0 stores it as 32-bit seconds,
/// version 1 as 64-bit - both count from the QuickTime epoch 1904-01-01.
/// A zero stamp means "unset" and reads as "no date".
fn mvhd_date<R: Read + Seek>(r: &mut R, payload: u64, end: u64) -> Option<String> {
    if payload + 12 > end {
        return None;
    }
    r.seek(SeekFrom::Start(payload)).ok()?;
    let mut version = [0u8; 4];
    r.read_exact(&mut version).ok()?;
    const EPOCH: i64 = 2_082_844_800; // 1904-01-01 to 1970-01-01 in seconds
    let created = match version[0] {
        0 => {
            let mut t = [0u8; 4];
            r.read_exact(&mut t).ok()?;
            u32::from_be_bytes(t) as i64
        }
        1 => {
            let mut t = [0u8; 8];
            r.read_exact(&mut t).ok()?;
            u64::from_be_bytes(t) as i64
        }
        _ => return None,
    };
    if created <= 0 {
        return None;
    }
    DateTime::from_timestamp(created - EPOCH, 0)
        .map(|d| d.naive_utc().format("%Y-%m-%dT%H:%M:%S").to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    /// The smallest JPEG-shaped container around a TIFF block: SOI, APP1
    /// (Exif header + the block), EOI - the fixture shape the thumb
    /// tests use for orientation.
    fn jpeg_with_tiff(tiff: Vec<u8>) -> Vec<u8> {
        let mut app = Vec::new();
        app.extend_from_slice(b"Exif\0\0");
        app.extend_from_slice(&tiff);
        let mut jpeg = vec![0xff, 0xd8];
        let len = app.len() as u16 + 2;
        jpeg.extend_from_slice(&[0xff, 0xe1]);
        jpeg.extend_from_slice(&len.to_be_bytes());
        jpeg.extend_from_slice(&app);
        jpeg.extend_from_slice(&[0xff, 0xd9]);
        jpeg
    }

    fn le(n: u32) -> [u8; 4] {
        n.to_le_bytes()
    }

    /// A little-endian IFD entry: tag, type (2 = ASCII, 4 = LONG),
    /// count, value (inline when 4 bytes, else a value offset).
    fn entry(tag: u16, kind: u16, count: u32, value: [u8; 4]) -> Vec<u8> {
        let mut e = Vec::new();
        e.extend_from_slice(&tag.to_le_bytes());
        e.extend_from_slice(&kind.to_le_bytes());
        e.extend_from_slice(&count.to_le_bytes());
        e.extend_from_slice(&value);
        e
    }

    /// A TIFF with one ASCII date entry at IFD0 (the `DateTime` tag).
    fn tiff_with_date(text: &str) -> Vec<u8> {
        let mut value = text.as_bytes().to_vec();
        value.push(0);
        let value_off = 8 + 2 + 12 + 4;
        let mut tiff = vec![0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00];
        tiff.extend_from_slice(&1u16.to_le_bytes());
        tiff.extend_from_slice(&entry(0x0132, 2, value.len() as u32, le(value_off)));
        tiff.extend_from_slice(&0u32.to_le_bytes());
        tiff.extend_from_slice(&value);
        tiff
    }

    /// IFD0 carries `DateTime` (2020) and points at an Exif sub-IFD that
    /// carries `DateTimeOriginal` (2026) - which must win.
    fn tiff_with_original() -> Vec<u8> {
        let old = b"2020:01:01 00:00:00\0";
        let real = b"2026:06:14 18:23:05\0";
        let old_off = 8 + 2 + 2 * 12 + 4; // behind IFD0
        let exif_off = old_off + old.len() as u32;
        let real_off = exif_off + 2 + 12 + 4; // behind the sub-IFD
        let mut tiff = vec![0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00];
        tiff.extend_from_slice(&2u16.to_le_bytes());
        tiff.extend_from_slice(&entry(0x0132, 2, old.len() as u32, le(old_off)));
        tiff.extend_from_slice(&entry(0x8769, 4, 1, le(exif_off)));
        tiff.extend_from_slice(&0u32.to_le_bytes());
        tiff.extend_from_slice(old);
        // The Exif sub-IFD: DateTimeOriginal.
        tiff.extend_from_slice(&1u16.to_le_bytes());
        tiff.extend_from_slice(&entry(0x9003, 2, real.len() as u32, le(real_off)));
        tiff.extend_from_slice(&0u32.to_le_bytes());
        tiff.extend_from_slice(real);
        tiff
    }

    fn box_bytes(kind: &[u8; 4], payload: &[u8]) -> Vec<u8> {
        let mut out = Vec::new();
        out.extend_from_slice(&((payload.len() + 8) as u32).to_be_bytes());
        out.extend_from_slice(kind);
        out.extend_from_slice(payload);
        out
    }

    fn mvhd_box(unix: u32) -> Vec<u8> {
        let mut payload = vec![0u8, 0, 0, 0]; // version 0 + flags
        payload.extend_from_slice(&(unix + 2_082_844_800).to_be_bytes());
        payload.extend_from_slice(&0u32.to_be_bytes()); // modification
        payload.extend_from_slice(&1000u32.to_be_bytes()); // timescale
        payload.extend_from_slice(&0u32.to_be_bytes()); // duration
        box_bytes(b"mvhd", &payload)
    }

    fn capture(bytes: &[u8]) -> Option<String> {
        capture_date(&mut Cursor::new(bytes))
    }

    #[test]
    fn file_names_carry_their_moment() {
        assert_eq!(
            name_date("20261111_151330.mp4"),
            Some("2026-11-11T15:13:30".to_string())
        );
        assert_eq!(
            name_date("IMG_20261111_151330.jpg"),
            Some("2026-11-11T15:13:30".to_string())
        );
        assert_eq!(
            name_date("VID_20260614-182305.mp4"),
            Some("2026-06-14T18:23:05".to_string())
        );
        // A burst shot's suffix keeps the second.
        assert_eq!(
            name_date("IMG_20261111_151330_2.jpg"),
            Some("2026-11-11T15:13:30".to_string())
        );
        // Date only: midnight of that day.
        assert_eq!(
            name_date("20261111.jpg"),
            Some("2026-11-11T00:00:00".to_string())
        );
    }

    #[test]
    fn names_without_a_real_date_stay_silent() {
        assert_eq!(name_date("report.pdf"), None);
        assert_eq!(name_date("12345678.txt"), None); // month 56
        assert_eq!(name_date("20261301_120000.mp4"), None); // month 13
        assert_eq!(name_date("SN12345678X.jpg"), None); // not a date
        assert_eq!(
            name_date("20261111_151330.mp4.bak-tmp"),
            name_date("20261111_151330.mp4")
        );
    }

    #[test]
    fn exif_datetime_format_is_the_camera_one() {
        assert_eq!(
            exif_datetime("2026:06:14 18:23:05"),
            Some("2026-06-14T18:23:05".to_string())
        );
        assert_eq!(
            exif_datetime("2026:06:14 18:23:05.123"),
            Some("2026-06-14T18:23:05".to_string())
        );
        assert_eq!(exif_datetime("not a date at all"), None);
    }

    #[test]
    fn jpeg_date_comes_from_exif() {
        assert_eq!(
            capture(&jpeg_with_tiff(tiff_with_date("2026:06:14 18:23:05"))),
            Some("2026-06-14T18:23:05".to_string())
        );
    }

    #[test]
    fn datetime_original_wins_over_datetime() {
        assert_eq!(
            capture(&jpeg_with_tiff(tiff_with_original())),
            Some("2026-06-14T18:23:05".to_string())
        );
    }

    #[test]
    fn no_date_anywhere_is_none() {
        assert_eq!(capture(&jpeg_with_tiff(tiff_with_date("garbage"))), None);
        assert_eq!(capture(&[0xff, 0xd8, 0xff, 0xd9]), None);
        assert_eq!(capture(b"plain text, no container"), None);
    }

    #[test]
    fn mp4_mvhd_creation_time() {
        let mut mp4 = box_bytes(b"ftyp", b"isom\0\0\0\0isom");
        mp4.extend_from_slice(&box_bytes(b"moov", &mvhd_box(1_750_000_000)));
        let expected = DateTime::from_timestamp(1_750_000_000, 0)
            .unwrap()
            .naive_utc()
            .format("%Y-%m-%dT%H:%M:%S")
            .to_string();
        assert_eq!(capture(&mp4), Some(expected));
    }

    #[test]
    fn moov_is_found_behind_a_big_mdat() {
        let mut mp4 = box_bytes(b"ftyp", b"isom\0\0\0\0isom");
        mp4.extend_from_slice(&box_bytes(b"mdat", &vec![0u8; 4096]));
        mp4.extend_from_slice(&box_bytes(b"moov", &mvhd_box(1_750_000_000)));
        assert!(capture(&mp4).is_some());
    }

    #[test]
    fn day_atom_is_the_filming_wall_time() {
        // data > ©day > ilst > meta > udta > moov, with an older mvhd
        // next to it - the wall time as filmed must win.
        let mut data_payload = vec![0u8; 8]; // type + locale
        data_payload.extend_from_slice(b"2026-06-14T18:23:05+02:00");
        let item = box_bytes(
            &[0xa9, b'd', b'a', b'y'],
            &box_bytes(b"data", &data_payload),
        );
        let ilst = box_bytes(b"ilst", &item);
        let mut meta_payload = vec![0u8, 0, 0, 0]; // meta's version/flags
        meta_payload.extend_from_slice(&ilst);
        let udta = box_bytes(b"udta", &box_bytes(b"meta", &meta_payload));
        let mut moov_payload = mvhd_box(1_600_000_000);
        moov_payload.extend_from_slice(&udta);
        let mp4 = box_bytes(b"moov", &moov_payload);
        assert_eq!(capture(&mp4), Some("2026-06-14T18:23:05".to_string()));
    }

    #[test]
    fn threegp_day_sits_in_udta_directly() {
        let day = box_bytes(&[0xa9, b'd', b'a', b'y'], b"2024-12-31T23:59:59+01:00");
        let mut mp4 = box_bytes(b"ftyp", b"3gp5\0\0\0\x003gp5");
        mp4.extend_from_slice(&box_bytes(b"moov", &box_bytes(b"udta", &day)));
        assert_eq!(capture(&mp4), Some("2024-12-31T23:59:59".to_string()));
    }

    #[test]
    fn unset_mvhd_stamp_is_no_date() {
        // A full mvhd body whose creation time is the raw "unset" 0.
        let mut payload = vec![0u8, 0, 0, 0];
        payload.extend_from_slice(&[0u8; 16]);
        let mp4 = box_bytes(b"moov", &box_bytes(b"mvhd", &payload));
        assert_eq!(capture(&mp4), None);
    }

    #[test]
    fn iso_naive_drops_the_offset() {
        assert_eq!(
            iso_naive("2026-06-14T18:23:05+02:00"),
            Some("2026-06-14T18:23:05".to_string())
        );
        assert_eq!(
            iso_naive("2026-06-14T18:23:05.000Z"),
            Some("2026-06-14T18:23:05".to_string())
        );
        assert_eq!(iso_naive("yesterday-ish"), None);
    }
}
