/** How a video's state reads to the person looking at it. */
const LABELS: Record<string, string> = {
  draft: "Not uploaded",
  recording: "Recording",
  uploading: "Uploading",
  processing: "Processing",
  ready: "Draft",
  published: "Published",
  failed: "Failed",
  deleted: "Deleted",
};
export const videoStatusLabel = (status: string): string => LABELS[status] ?? status;
