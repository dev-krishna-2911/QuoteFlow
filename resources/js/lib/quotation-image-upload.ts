/** Longest side the browser shrinks a picture to before uploading. */
export const PICTURE_MAX_SIDE = 800;

/**
 * Largest original the browser will open. It is larger than the server's
 * 5 MB limit because the browser shrinks the picture before sending it.
 */
export const PICTURE_MAX_SOURCE_BYTES = 15 * 1024 * 1024;

export type UploadedPicture = { id: number; url: string };

function xsrfToken(): string {
    const match = document.cookie.match(/XSRF-TOKEN=([^;]+)/);

    return match ? decodeURIComponent(match[1]) : '';
}

/**
 * Opens a photo in the browser (JPEG, PNG, WebP, GIF...), shrinks it to
 * 800 px and sends it as PNG. The server cannot read JPEG or WebP itself; it
 * checks the PNG is a real picture and saves a clean copy.
 */
export async function uploadQuotationPicture(
    file: File,
): Promise<UploadedPicture> {
    if (!file.type.startsWith('image/')) {
        throw new Error('Choose a picture file (JPEG, PNG, WebP or GIF).');
    }

    if (file.size > PICTURE_MAX_SOURCE_BYTES) {
        throw new Error('The picture can be at most 15 MB.');
    }

    let bitmap: ImageBitmap;

    try {
        bitmap = await createImageBitmap(file);
    } catch {
        throw new Error(
            'This picture could not be opened. Try a JPEG or PNG file.',
        );
    }

    const scale = Math.min(
        1,
        PICTURE_MAX_SIDE / Math.max(bitmap.width, bitmap.height),
    );
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas
        .getContext('2d')
        ?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    return uploadCanvas(canvas, 'photo');
}

/**
 * A photo as a PNG file for an import: opened in the browser (JPEG, PNG,
 * WebP, GIF...), shrunk to 800 px, named as the original with a .png
 * ending. A PNG that is already small enough is sent as it is.
 */
export async function pictureAsPngFile(file: File): Promise<File> {
    if (!file.type.startsWith('image/')) {
        throw new Error(`${file.name} is not a picture.`);
    }

    if (file.size > PICTURE_MAX_SOURCE_BYTES) {
        throw new Error(`${file.name} is larger than 15 MB.`);
    }

    let bitmap: ImageBitmap;

    try {
        bitmap = await createImageBitmap(file);
    } catch {
        throw new Error(`${file.name} could not be opened as a picture.`);
    }

    if (
        file.type === 'image/png' &&
        Math.max(bitmap.width, bitmap.height) <= PICTURE_MAX_SIDE
    ) {
        bitmap.close();

        return file;
    }

    const scale = Math.min(
        1,
        PICTURE_MAX_SIDE / Math.max(bitmap.width, bitmap.height),
    );
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas
        .getContext('2d')
        ?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png'),
    );

    if (!blob) {
        throw new Error(`${file.name} could not be converted.`);
    }

    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.png', {
        type: 'image/png',
    });
}

/** Longest side of a letterhead page picture: A4 height at 150 dpi. */
export const DESIGN_PAGE_MAX_SIDE = 1754;

/**
 * Sends a drawn canvas as PNG. Photos and letterhead design pages use the
 * same endpoint; the server checks and re-saves either.
 */
export async function uploadCanvas(
    canvas: HTMLCanvasElement,
    purpose: 'photo' | 'design_page',
): Promise<UploadedPicture> {
    const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png'),
    );

    if (!blob) {
        throw new Error('The picture could not be prepared for upload.');
    }

    const body = new FormData();
    body.append('image', blob, 'picture.png');
    body.append('purpose', purpose);

    const response = await fetch('/sales-executive/quotation-images', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
            Accept: 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            'X-XSRF-TOKEN': xsrfToken(),
        },
        body,
    });
    const json = (await response.json().catch(() => ({}))) as {
        id?: number;
        url?: string;
        message?: string;
        errors?: Record<string, string[]>;
    };

    if (!response.ok || !json.id || !json.url) {
        throw new Error(
            (json.errors ? Object.values(json.errors)[0]?.[0] : undefined) ??
                json.message ??
                'The picture could not be uploaded.',
        );
    }

    return { id: json.id, url: json.url };
}
