import { AttachmentKind, FileTypeRule } from '../models/attachment';

/** Port to the administrator-managed lists of allowed file extensions. */
export abstract class FileTypeGateway {
  abstract list(): Promise<FileTypeRule[]>;
  abstract save(kind: AttachmentKind, extensions: readonly string[], version: number): Promise<FileTypeRule>;
}
