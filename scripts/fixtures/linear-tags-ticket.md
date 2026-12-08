# Sample ticket: fake widget export

The fake widget export should finish in <5 days, and the batch size must stay a < b for the sample run.

## Acceptance criteria

- Export the sample widgets as <linear-comment id="00000000-1111-2222-3333-444444444444" resolved="false">CSV and JSON</linear-comment> files
- Keep the <linear-comment id="55555555-6666-7777-8888-999999999999" resolved="true">existing fake columns</linear-comment> in order
- Show a warning when rows <= 0 or the score is <-1

<linear-embed type="figma">{"href":"https://www.figma.com/design/EXAMPLE/File?node-id=1-2","title":"Example Design","nodeName":null,"fetched":true}</linear-embed>

Notes with an unknown tag: <sample-note kind="fake">keep this note</sample-note> and a lone <sample-marker id="m1" /> marker.

Code stays as is: `a < b` and

```ts
if (rows < 5) return '<linear-comment>';
```
