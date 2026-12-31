import type { ArticleMutation } from "../sync-model";

export type ReaderEdit = Extract<
  ArticleMutation,
  {
    type:
      | "highlight"
      | "unhighlight"
      | "writeThought"
      | "note"
      | "sentencePut"
      | "sentenceDelete";
  }
>;

export type WriteReaderEdit = (
  entryId: string,
  edit: ReaderEdit,
) => Promise<unknown>;
