/**
 * Media files the file workbench previews instead of showing as text. Main
 * serves them on `pi-gui-file://` so their bytes are streamed (with range
 * support, so video can seek) rather than sent through IPC.
 */

/** Scheme main serves workspace media files on. */
export const WORKSPACE_FILE_SCHEME = "pi-gui-file";

export type WorkspaceFileMediaKind = "image" | "video" | "audio";

const MEDIA_MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  avif: "image/avif",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  m4v: "video/x-m4v",
  ogv: "video/ogg",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  flac: "audio/flac",
  aac: "audio/aac",
};

function extensionOf(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

/** The media type main serves for this path, or undefined for a text/other file. */
export function workspaceFileMediaMime(path: string): string | undefined {
  return MEDIA_MIME_BY_EXTENSION[extensionOf(path)];
}

export function workspaceFileMediaKind(path: string): WorkspaceFileMediaKind | undefined {
  const mime = workspaceFileMediaMime(path);
  if (!mime) return undefined;
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  return mime.startsWith("audio/") ? "audio" : undefined;
}

/** The `pi-gui-file://` URL the renderer loads a workspace file from. */
export function workspaceFileUrl(workspaceId: string, path: string): string {
  const encodedPath = path
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${WORKSPACE_FILE_SCHEME}://file/${encodeURIComponent(workspaceId)}/${encodedPath}`;
}

/** Splits a `pi-gui-file://` URL back into the workspace id and file path. */
export function parseWorkspaceFileUrl(
  requestUrl: string,
): { readonly workspaceId: string; readonly path: string } | undefined {
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return undefined;
  }
  const segments = url.pathname.split("/").slice(1).map(decodeURIComponent);
  const [workspaceId, ...pathSegments] = segments;
  const filePath = pathSegments.join("/");
  if (!workspaceId || !filePath) {
    return undefined;
  }
  return { workspaceId, path: filePath };
}
