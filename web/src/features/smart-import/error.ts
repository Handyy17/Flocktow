// Only these messages are safe to show. Parser, browser and network errors
// can include implementation details or snippets of the uploaded file.
export class ImportError extends Error {}
