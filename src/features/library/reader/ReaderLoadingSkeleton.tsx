import * as m from "../../../paraglide/messages.js";

export function ReaderBodySkeleton() {
  return (
    <div
      className="reader-body-skeleton"
      role="status"
      aria-label={m.reader_body_loading()}
    >
      {[
        [92, 100, 86],
        [96, 89, 74],
        [94, 82],
      ].map((paragraph, index) => (
        <div className="reader-skeleton-paragraph" key={index}>
          {paragraph.map((width) => (
            <div
              className="skeleton-line"
              key={width}
              style={{ width: `${width}%`, height: 14 }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function ReaderLoadingSkeleton() {
  return (
    <div
      className="library-reader"
      role="status"
      aria-label={m.reader_body_loading()}
    >
      <div className="reader-toolbar" aria-hidden="true">
        <div
          className="reader-toolbar-left skeleton-pill"
          style={{ width: 28, height: 28 }}
        />
        <div
          className="reader-toolbar-title skeleton-line"
          style={{ width: 128 }}
        />
        <div
          className="reader-toolbar-actions skeleton-pill"
          style={{ width: 28, height: 28 }}
        />
      </div>
      <div className="reader-scroll" aria-hidden="true">
        <div className="reader-article">
          <div className="reader-article-header">
            <div
              className="skeleton-line"
              style={{ width: "78%", height: "clamp(28px, 4vw, 40px)" }}
            />
            <div className="reader-byline">
              <div className="skeleton-line" style={{ width: "26%" }} />
            </div>
          </div>
          <ReaderBodySkeleton />
        </div>
      </div>
    </div>
  );
}
