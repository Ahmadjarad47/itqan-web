import { EntityId } from '../models';

/** A file the server built, with the name it suggested. */
export interface ReportFile {
  readonly blob: Blob;
  readonly fileName: string;
}

/**
 * The Excel progress report of one branch of the product tree: a summary sheet, a sheet per direct
 * sub-branch, then the tasks and purchases of the branch. The server builds the whole workbook.
 */
export abstract class BranchReportGateway {
  abstract download(nodeId: EntityId): Promise<ReportFile>;
}
