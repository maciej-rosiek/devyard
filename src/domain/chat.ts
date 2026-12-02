export type ChatProposal =
  | { kind: 'start'; title: string; description: string; repositories: string[]; workflow: string }
  | { kind: 'redirect'; title: string; description: string; repositories: string[] };

export interface ChatAttachment {
  id: string;
  name: string;
  mediaType: string;
  size: number;
  path: string;
}

export interface ChatMessage {
  role: 'person' | 'agent';
  text: string;
  at: string;
  proposal: ChatProposal | null;
  attachments: ChatAttachment[];
}

export interface ChatView {
  scope: string;
  running: boolean;
  stoppable: boolean;
  messages: ChatMessage[];
}
