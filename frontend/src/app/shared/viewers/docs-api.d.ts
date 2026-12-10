/** The slice of the OnlyOffice Document Server API (api.js) the office viewer uses. */
interface DocsApiEditor {
  destroyEditor(): void;
}

interface DocsApi {
  DocEditor: new (placeholderId: string, config: unknown) => DocsApiEditor;
}

interface Window {
  DocsAPI?: DocsApi;
}
