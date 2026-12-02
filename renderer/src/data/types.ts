export interface Thread {
  id: string;
  title: string;
  createdAt: number;
}

export interface Message {
  id: string;
  threadId: string;
  author: 'me' | 'bot';
  kind: 'fyi' | 'decision' | 'chat';
  text: string;
  createdAt: number;
  status: MessageStatus;
  options?: string[];
}

export type MessageStatus = 
  | { type: 'fyi'; read: boolean }
  | { type: 'decision'; answered: boolean; choice?: string }
  | { type: 'chat' };

export interface AppState {
  threads: Thread[];
  messages: Message[];
  selectedThreadId: string | null;
}
