import React, { createContext, useCallback, useContext, useState } from 'react';
import {
  MAX_UNIVERSAL_DROP_BYTES,
  detectFileKind,
  detectPastedTextKind,
  formatBytes,
  type FileDetectionResult,
} from '../utils/fileDetect';

export interface DroppedItem {
  id: string;
  source: 'file' | 'paste';
  name: string;
  mimeType: string;
  size: number;
  detection: FileDetectionResult;
  file?: File;
  text?: string;
}

interface HandoffPayload {
  toolId: string;
  item: DroppedItem;
}

interface FileDropContextValue {
  items: DroppedItem[];
  dropError: string | null;
  addFiles: (fileList: FileList | File[]) => Promise<void>;
  addPastedText: (text: string, label?: string) => void;
  removeItem: (id: string) => void;
  clearItems: () => void;
  dismissError: () => void;
  stageForTool: (toolId: string, item: DroppedItem) => void;
  consumeForTool: (toolId: string) => DroppedItem | null;
}

const FileDropContext = createContext<FileDropContextValue | null>(null);

let counter = 0;
function nextId(): string {
  counter += 1;
  return `drop-${Date.now()}-${counter}`;
}

export const FileDropProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<DroppedItem[]>([]);
  const [dropError, setDropError] = useState<string | null>(null);
  const [handoff, setHandoff] = useState<HandoffPayload | null>(null);

  const addFiles = useCallback(async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const added: DroppedItem[] = [];
    const errors: string[] = [];

    for (const file of files) {
      if (file.size > MAX_UNIVERSAL_DROP_BYTES) {
        errors.push(`"${file.name}" (${formatBytes(file.size)}) exceeds the 25 MB browser drop limit.`);
        continue;
      }
      try {
        const headerSlice = await file.slice(0, 16).arrayBuffer();
        const detection = detectFileKind(file.name, file.type, new Uint8Array(headerSlice));
        const shouldReadText =
          (detection.kind === 'json' ||
            detection.kind === 'csv' ||
            detection.kind === 'svg' ||
            detection.kind === 'text' ||
            detection.kind === 'cert' ||
            detection.kind === 'ssh-key') &&
          file.size <= 5 * 1024 * 1024;

        let text: string | undefined;
        if (shouldReadText) {
          text = await file.text();
        }

        added.push({
          id: nextId(),
          source: 'file',
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          detection,
          file,
          text,
        });
      } catch {
        errors.push(`Could not read "${file.name}". Please try another file.`);
      }
    }

    if (added.length > 0) {
      setItems((prev) => [...added, ...prev].slice(0, 12));
    }
    setDropError(errors.length > 0 ? errors.join(' ') : null);
  }, []);

  const addPastedText = useCallback((text: string, label?: string) => {
    const clean = text.trim();
    if (!clean) {
      setDropError('Clipboard did not contain any text or supported files.');
      return;
    }
    const bytes = new TextEncoder().encode(clean).length;
    const detection = detectPastedTextKind(clean);
    const item: DroppedItem = {
      id: nextId(),
      source: 'paste',
      name: label || `${detection.label} (pasted)`,
      mimeType: 'text/plain',
      size: bytes,
      detection,
      text: clean,
    };
    setItems((prev) => [item, ...prev].slice(0, 12));
    setDropError(null);
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
  }, []);

  const clearItems = useCallback(() => {
    setItems([]);
    setDropError(null);
  }, []);

  const dismissError = useCallback(() => setDropError(null), []);

  const stageForTool = useCallback((toolId: string, item: DroppedItem) => {
    setHandoff({ toolId, item });
  }, []);

  const consumeForTool = useCallback(
    (toolId: string) => {
      if (handoff && handoff.toolId === toolId) {
        const picked = handoff.item;
        setHandoff(null);
        return picked;
      }
      return null;
    },
    [handoff]
  );

  return (
    <FileDropContext.Provider
      value={{
        items,
        dropError,
        addFiles,
        addPastedText,
        removeItem,
        clearItems,
        dismissError,
        stageForTool,
        consumeForTool,
      }}
    >
      {children}
    </FileDropContext.Provider>
  );
};

export function useFileDrop(): FileDropContextValue {
  const ctx = useContext(FileDropContext);
  if (!ctx) {
    throw new Error('useFileDrop must be used inside FileDropProvider');
  }
  return ctx;
}
