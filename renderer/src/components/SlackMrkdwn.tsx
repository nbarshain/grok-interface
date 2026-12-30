import { parseSlack, type SlackInline } from '../data/slackMrkdwn';
import { CodeBlock } from './CodeBlock';
import { SlackMention } from './SlackMention';

/** Slack mrkdwn as Slack shows it, for display only: draft cards and sent drafts keep their raw text. */
export function SlackMrkdwn({ text }: { text: string }) {
  return parseSlack(text).map((b, i) =>
    b.type === 'code' ? (
      <CodeBlock key={i}>
        <code>{b.text}</code>
      </CodeBlock>
    ) : (
      <div key={i} className={`slack-line${b.quote ? ' quote' : ''}${b.bullet ? ' bullet' : ''}`}>
        {b.children.length ? (
          <span>
            <Inline nodes={b.children} />
          </span>
        ) : (
          <br />
        )}
      </div>
    ),
  );
}

function Inline({ nodes }: { nodes: SlackInline[] }) {
  return nodes.map((n, i) => {
    if (n.type === 'text') return n.text;
    if (n.type === 'code') return <code key={i}>{n.text}</code>;
    if (n.type === 'mention') return <SlackMention key={i} id={n.id} label={n.label} />;
    if (n.type === 'link') {
      return (
        <a key={i} href={n.url} target="_blank" rel="noreferrer" title={n.url}>
          {n.label}
        </a>
      );
    }
    const Tag = n.type === 'bold' ? 'strong' : n.type === 'italic' ? 'em' : 's';
    return (
      <Tag key={i}>
        <Inline nodes={n.children} />
      </Tag>
    );
  });
}

/** A sent Slack draft in Noah's bubble: the lead-in, then the body formatted in a quote. */
export function SentSlackDraft({ lead, body }: { lead: string; body: string }) {
  return (
    <div className="message-text">
      <p>{lead}</p>
      <blockquote className="sent-slack-draft">
        <SlackMrkdwn text={body} />
      </blockquote>
    </div>
  );
}
