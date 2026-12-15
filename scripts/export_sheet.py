#!/usr/bin/env python3
"""Export one local, fixed-size [data-sheet] HTML composition at its specified size."""
import argparse
import math
import os
import re
import sys
import tempfile
from pathlib import Path

import fitz
from PIL import Image, ImageCms
from playwright.sync_api import sync_playwright

UNIT_INCHES = {"in": 1, "cm": 1 / 2.54, "mm": 1 / 25.4, "px": 1 / 96}


def sheet_size(value):
    match = re.fullmatch(r"(\d+(?:\.\d+)?)[x×](\d+(?:\.\d+)?)(mm|cm|in|px)", value.lower())
    if not match:
        raise argparse.ArgumentTypeError("Use WIDTHxHEIGHT and mm, cm, in or px, e.g. 800x1800mm.")
    w, h = map(float, match.groups()[:2])
    unit = match[3]
    if min(w, h) <= 0 or not all(map(math.isfinite, (w, h))):
        raise argparse.ArgumentTypeError("Width and height must be finite and positive.")
    if unit == "px" and not (w.is_integer() and h.is_integer()):
        raise argparse.ArgumentTypeError("Pixel dimensions must be integers.")
    return w, h, unit


def print_sheet(source, size, channel):
    w, h, unit = size
    css_width, css_height = [n * UNIT_INCHES[unit] * 96 for n in (w, h)]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=channel)
        try:
            page = browser.new_page(viewport={"width": math.ceil(css_width), "height": math.ceil(css_height)})
            failures = []
            page.on("requestfailed", lambda req: failures.append(req.url))
            page.on("pageerror", lambda exc: failures.append(str(exc)))
            page.route(re.compile(r"^https?://"), lambda route: route.abort())
            page.emulate_media(media="print", reduced_motion="reduce")
            page.goto(source.as_uri(), wait_until="load")
            page.add_style_tag(content=f"@page {{ size: {w}{unit} {h}{unit}; margin: 0; }}")
            sheet = page.locator("[data-sheet]")
            if sheet.count() != 1:
                raise ValueError("Expected one [data-sheet] artboard in the HTML.")
            page.evaluate("""async () => {
                await Promise.all(Array.from(document.images, img => img.decode()));
                await document.fonts.ready;
                if (Array.from(document.fonts).some(f => f.status === 'error'))
                    throw Error('A declared font failed to load');
            }""")
            rect = sheet.bounding_box()
            if (not rect or abs(rect["width"] - css_width) > 0.25
                    or abs(rect["height"] - css_height) > 0.25
                    or abs(rect["x"]) > 0.25 or abs(rect["y"]) > 0.25):
                raise ValueError(f"Print artboard must start at (0,0) and match --size. Found {rect}.")
            result = page.pdf(prefer_css_page_size=True, print_background=True, display_header_footer=False)
            if failures:
                raise ValueError("Resources or scripts failed: " + ", ".join(failures[:4]))
            return result
        finally:
            browser.close()


def exact_page(raw, width_pt, height_pt):
    """Normalize Chromium's sub-millimetre paper rounding, retaining vector text."""
    with fitz.open(stream=raw, filetype="pdf") as source:
        if len(source) != 1:
            raise ValueError(f"Expected one printed page, got {len(source)}. Inspect print overflow.")
        page = source[0]
        if max(abs(width_pt - page.rect.width), abs(height_pt - page.rect.height)) > 1.5:
            raise ValueError("Printed paper size differs from the supplied dimensions.")
        output = fitz.open()
        target = output.new_page(width=width_pt, height=height_pt)
        target.show_pdf_page(target.rect, source, 0, keep_proportion=False)
        transform = page.rect.torect(target.rect)
        for link in page.get_links():
            if link["kind"] == fitz.LINK_URI:
                target.insert_link({"kind": fitz.LINK_URI, "from": link["from"] * transform, "uri": link["uri"]})
        return output


def rasterize(page, destination, size_px, ppi, quality):
    w, h = size_px
    pix = page.get_pixmap(matrix=fitz.Matrix(w / page.rect.width, h / page.rect.height),
                          alpha=False, colorspace=fitz.csRGB)
    image = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    del pix
    if image.size != size_px:
        if max(abs(image.width - w), abs(image.height - h)) > 1:
            raise ValueError("Unexpected raster canvas size.")
        image = image.resize(size_px, Image.Resampling.LANCZOS)
    options = {"icc_profile": ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()}
    if ppi:
        options["dpi"] = (ppi, ppi)
    if destination.suffix.lower() in (".jpg", ".jpeg"):
        options.update(quality=quality, subsampling=0, optimize=True)
    image.save(destination, **options)
    with Image.open(destination) as check:
        if check.size != size_px or check.mode != "RGB":
            raise ValueError("Raster verification failed.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", type=Path)
    parser.add_argument("output", type=Path, help="One .pdf, .png, .jpg or .jpeg")
    parser.add_argument("--size", required=True, type=sheet_size)
    parser.add_argument("--ppi", type=int, help="Required density for a physical-size raster output")
    parser.add_argument("--max-bytes", type=int, help="Reject files above the platform limit")
    parser.add_argument("--quality", type=int, default=94, help="JPEG quality from 1 to 100")
    parser.add_argument("--channel", help="Installed Chromium channel, e.g. chrome")
    args = parser.parse_args()
    source, dest = args.html.resolve(), args.output.resolve()
    w, h, unit = args.size
    suffix = dest.suffix.lower()
    if source == dest or not source.is_file() or suffix not in (".pdf", ".jpg", ".jpeg", ".png"):
        parser.error("Provide an existing HTML source and a separate PDF/PNG/JPEG output.")
    if args.ppi is not None and args.ppi <= 0 or not 1 <= args.quality <= 100:
        parser.error("Use positive --ppi and --quality from 1 to 100.")
    if suffix != ".pdf" and unit != "px" and args.ppi is None:
        parser.error("Physical-size image export requires --ppi.")
    if args.max_bytes is not None and args.max_bytes <= 0:
        parser.error("--max-bytes must be positive.")

    inches = [n * UNIT_INCHES[unit] for n in (w, h)]
    raw = print_sheet(source, args.size, args.channel)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with exact_page(raw, *(n * 72 for n in inches)) as doc, tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        staged = Path(tmp) / dest.name
        if suffix == ".pdf":
            doc.save(staged, garbage=3, deflate=True)
            info = f"1 page, {w:g} × {h:g} {unit}"
        else:
            size_px = ((int(w), int(h)) if unit == "px" else
                       tuple(math.ceil(round(n * args.ppi, 9)) for n in inches))
            rasterize(doc[0], staged, size_px, args.ppi, args.quality)
            info = f"{size_px[0]} × {size_px[1]} px, RGB"
        file_size = staged.stat().st_size
        if args.max_bytes and file_size > args.max_bytes:
            raise ValueError(f"{file_size} bytes exceeds the {args.max_bytes}-byte limit.")
        os.replace(staged, dest)
    print(f"{dest} · {info} · {file_size} bytes")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        sys.exit(f"Export failed: {exc}")
