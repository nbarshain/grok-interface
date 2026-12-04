import { DiffEditor, loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/editor/editor.api';
import 'monaco-editor/features/register.all';
import 'monaco-editor/languages/definitions/markdown/register';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';

// Bundled with the app instead of @monaco-editor/react's default CDN loader, so the diff works offline.
self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });

monaco.editor.defineTheme('grok-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [],
  colors: {
    'editor.background': '#1a1a22',
    'editorGutter.background': '#1a1a22',
    'editor.foreground': '#e8e8f0',
    'editorLineNumber.foreground': '#5c5c6e',
    'diffEditor.border': '#2f2f3c',
  },
});

const OPTIONS: monaco.editor.IDiffEditorConstructionOptions = {
  renderSideBySide: true,
  useInlineViewWhenSpaceIsLimited: false,
  originalEditable: false,
  readOnly: false,
  wordWrap: 'on',
  diffWordWrap: 'on',
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  automaticLayout: true,
  fontSize: 13,
  renderOverviewRuler: false,
  contextmenu: false,
};

interface DiffViewProps {
  /** The backup (left, read-only). */
  original: string;
  /** The proposed file as on disk (right, editable). */
  modified: string;
  onChange: (text: string) => void;
}

export default function DiffView({ original, modified, onChange }: DiffViewProps) {
  return (
    <DiffEditor
      className="markdown-diff"
      original={original}
      modified={modified}
      language="markdown"
      theme="grok-dark"
      options={OPTIONS}
      onMount={(editor) => {
        const right = editor.getModifiedEditor();
        right.onDidChangeModelContent(() => onChange(right.getValue()));
      }}
    />
  );
}
