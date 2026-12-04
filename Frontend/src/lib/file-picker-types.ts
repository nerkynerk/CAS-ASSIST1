/** A file chosen on the device, ready to upload. */
export interface PickedFile {
  name: string;
  size: number;
  mimeType: string;
  body: Blob | ArrayBuffer;
}
