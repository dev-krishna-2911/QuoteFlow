/**
 * "Your own format" (E2): turns a letterhead (PDF, PNG, JPG or WebP) into A4
 * page pictures in the browser, finds the empty writing area and the main
 * colour. The pages are then uploaded like photos, so the server checks
 * and re-saves every one; nothing from the original file is kept.
 */

/** A4 at 150 dpi. */
export const PAGE_WIDTH_PX = 1240;
export const PAGE_HEIGHT_PX = 1754;
const MM_PER_PX = 297 / PAGE_HEIGHT_PX;

export const MAX_DESIGN_PAGES = 6;
export const MAX_DESIGN_BYTES = 15 * 1024 * 1024;

export type DesignMargins = {
    top: number;
    right: number;
    bottom: number;
    left: number;
};

/** Reads the file into at most six A4 page canvases. */
export async function readDesignFile(
    file: File,
    maxPages: number = MAX_DESIGN_PAGES,
): Promise<HTMLCanvasElement[]> {
    if (file.size > MAX_DESIGN_BYTES) {
        throw new Error('The design file can be at most 15 MB.');
    }

    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

    if (isPdf) {
        return readPdf(file, maxPages);
    }

    if (!file.type.startsWith('image/')) {
        throw new Error('Choose a PDF, PNG or JPG file.');
    }

    let bitmap: ImageBitmap;

    try {
        bitmap = await createImageBitmap(file);
    } catch {
        throw new Error('This picture could not be opened. Try a PNG or JPG.');
    }

    const page = blankPage();
    drawFitted(page, bitmap, bitmap.width, bitmap.height);
    bitmap.close();

    return [page];
}

async function readPdf(
    file: File,
    maxPages: number,
): Promise<HTMLCanvasElement[]> {
    // Loaded only when a PDF is chosen, so other pages stay small.
    const pdfjs = await import('pdfjs-dist');
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

    // pdf.js 6 never evaluates code from the file; XFA forms stay off.
    const task = pdfjs.getDocument({
        data: new Uint8Array(await file.arrayBuffer()),
        enableXfa: false,
    });
    let pdf;

    try {
        pdf = await task.promise;
    } catch {
        await task.destroy();
        throw new Error(
            'This PDF could not be read. It may be damaged or password protected.',
        );
    }

    const pages: HTMLCanvasElement[] = [];
    const count = Math.min(pdf.numPages, maxPages);

    for (let number = 1; number <= count; number++) {
        const pdfPage = await pdf.getPage(number);
        const base = pdfPage.getViewport({ scale: 1 });
        const scale = Math.min(
            PAGE_WIDTH_PX / base.width,
            PAGE_HEIGHT_PX / base.height,
        );
        const viewport = pdfPage.getViewport({ scale });
        const drawn = window.document.createElement('canvas');
        drawn.width = Math.round(viewport.width);
        drawn.height = Math.round(viewport.height);
        const context = drawn.getContext('2d');

        if (!context) {
            throw new Error('The browser could not draw the PDF.');
        }

        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, drawn.width, drawn.height);
        await pdfPage.render({
            canvas: drawn,
            canvasContext: context,
            viewport,
        }).promise;

        const page = blankPage();
        drawFitted(page, drawn, drawn.width, drawn.height);
        pages.push(page);
    }

    await task.destroy();

    return pages;
}

function blankPage(): HTMLCanvasElement {
    const canvas = window.document.createElement('canvas');
    canvas.width = PAGE_WIDTH_PX;
    canvas.height = PAGE_HEIGHT_PX;
    const context = canvas.getContext('2d');

    if (context) {
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
    }

    return canvas;
}

/** Draws the source centred on the A4 page, keeping its proportions. */
function drawFitted(
    page: HTMLCanvasElement,
    source: CanvasImageSource,
    width: number,
    height: number,
): void {
    const scale = Math.min(PAGE_WIDTH_PX / width, PAGE_HEIGHT_PX / height);
    const drawWidth = width * scale;
    const drawHeight = height * scale;
    page.getContext('2d')?.drawImage(
        source,
        (PAGE_WIDTH_PX - drawWidth) / 2,
        (PAGE_HEIGHT_PX - drawHeight) / 2,
        drawWidth,
        drawHeight,
    );
}

/** A demo letterhead to try the feature without a file. */
export function sampleDesign(companyName: string): HTMLCanvasElement {
    const page = blankPage();
    const context = page.getContext('2d');

    if (!context) {
        return page;
    }

    context.fillStyle = '#0f766e';
    context.fillRect(0, 0, PAGE_WIDTH_PX, 150);
    context.fillStyle = '#ffffff';
    context.font = 'bold 54px sans-serif';
    context.fillText(companyName.slice(0, 32), 80, 95);
    context.font = '26px sans-serif';
    context.fillText(
        'Sample letterhead · replace with your own design',
        80,
        132,
    );
    context.fillStyle = '#99f6e4';
    context.fillRect(0, 150, PAGE_WIDTH_PX, 10);
    context.fillStyle = '#0f766e';
    context.fillRect(0, PAGE_HEIGHT_PX - 90, PAGE_WIDTH_PX, 90);
    context.fillStyle = '#ffffff';
    context.font = '24px sans-serif';
    context.fillText(
        'Registered office · phone · email · website',
        80,
        PAGE_HEIGHT_PX - 38,
    );

    return page;
}

function isInk(data: Uint8ClampedArray, index: number): boolean {
    const r = data[index];
    const g = data[index + 1];
    const b = data[index + 2];
    const a = data[index + 3];

    return a > 40 && (r < 232 || g < 232 || b < 232);
}

/**
 * The biggest empty band between the header and the footer, in millimetres,
 * with a little breathing room. Full-height side stripes become the left
 * and right margins.
 */
export function detectWritingArea(page: HTMLCanvasElement): DesignMargins {
    const context = page.getContext('2d');
    const fallback = { top: 40, right: 15, bottom: 30, left: 15 };

    if (!context) {
        return fallback;
    }

    const { width, height } = page;
    const data = context.getImageData(0, 0, width, height).data;
    const step = 2;

    // Column coverage, to find side stripes.
    const columnInk = new Uint32Array(width);

    for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
            if (isInk(data, (y * width + x) * 4)) {
                columnInk[x]++;
            }
        }
    }

    const rows = height / step;
    let left = 0;

    while (left < width / 3 && columnInk[left - (left % step)] > rows * 0.8) {
        left += step;
    }

    let right = width - 1;

    while (
        right > (width * 2) / 3 &&
        columnInk[right - (right % step)] > rows * 0.8
    ) {
        right -= step;
    }

    // Longest run of rows without ink between the stripes.
    let bestStart = -1;
    let bestLength = 0;
    let runStart = -1;

    for (let y = 0; y <= height; y += step) {
        let empty = y < height;

        if (empty) {
            for (let x = left; x <= right; x += step) {
                if (isInk(data, (y * width + x) * 4)) {
                    empty = false;
                    break;
                }
            }
        }

        if (empty && runStart < 0) {
            runStart = y;
        }

        if (!empty && runStart >= 0) {
            if (y - runStart > bestLength) {
                bestLength = y - runStart;
                bestStart = runStart;
            }

            runStart = -1;
        }
    }

    if (bestStart < 0 || bestLength < height * 0.3) {
        return fallback;
    }

    const pad = 6;
    const mm = (px: number) => Math.round(px * MM_PER_PX * 10) / 10;

    return {
        top: Math.min(120, Math.max(8, mm(bestStart) + pad)),
        bottom: Math.min(
            120,
            Math.max(8, mm(height - (bestStart + bestLength)) + pad),
        ),
        left: Math.min(60, Math.max(12, mm(left) + pad)),
        right: Math.min(60, Math.max(12, mm(width - 1 - right) + pad)),
    };
}

/** The most common strong colour of the page, for headings and lines. */
export function dominantColour(page: HTMLCanvasElement): string | null {
    const context = page.getContext('2d');

    if (!context) {
        return null;
    }

    const { data } = context.getImageData(0, 0, page.width, page.height);
    const buckets = new Map<
        string,
        { count: number; r: number; g: number; b: number }
    >();

    for (let index = 0; index < data.length; index += 4 * 16) {
        const r = data[index];
        const g = data[index + 1];
        const b = data[index + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);

        // Skip white, black, grey and see-through pixels.
        if (data[index + 3] < 200 || max > 235 || max < 40 || max - min < 40) {
            continue;
        }

        const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
        const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
        bucket.count++;
        bucket.r += r;
        bucket.g += g;
        bucket.b += b;
        buckets.set(key, bucket);
    }

    let best: { count: number; r: number; g: number; b: number } | null = null;

    for (const bucket of buckets.values()) {
        if (!best || bucket.count > best.count) {
            best = bucket;
        }
    }

    if (!best || best.count < 20) {
        return null;
    }

    const hex = (value: number) =>
        Math.round(value / best.count)
            .toString(16)
            .padStart(2, '0');

    return `#${hex(best.r)}${hex(best.g)}${hex(best.b)}`;
}
