import Link from "next/link";

// A small, safe subset of Markdown. Everything is rendered as text nodes, never as HTML.
// "base" is the repository's address, used to link F-numbers.
export default function Rich({ text, base }: { text: string; base?: string }) {
  const inline = (line: string) =>
    line.split(/(`[^`]+`|\*\*[^*]+\*\*|https?:\/\/[^\s<>()]+[^\s<>().,;:!?]|\bF-\d+\b|(?<![\w@.])@[a-z0-9._+-]*[a-z0-9_+-])/gi)
      .map((part, i) => {
        if (i % 2 === 0) return part;
        if (part.startsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
        if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
        if (part.startsWith("@")) return <span className="mention" key={i}>{part}</span>;
        if (/^http/i.test(part)) return <a key={i} href={part} target="_blank" rel="noreferrer">{part}</a>;
        return base ? <Link key={i} href={`${base}/features/${part.slice(2)}`}>{part}</Link> : part;
      });

  const blocks: React.ReactNode[] = [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length; ) {
    const key = i;
    if (lines[i].startsWith("```")) {
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].startsWith("```"); i++) code.push(lines[i]);
      i++;
      blocks.push(<pre key={key}><code>{code.join("\n")}</code></pre>);
    } else if (/^#{1,3} /.test(lines[i])) {
      const [marks] = lines[i].split(" ");
      const Heading = (["h2", "h3", "h4"] as const)[marks.length - 1];
      blocks.push(<Heading key={key}>{inline(lines[i++].slice(marks.length + 1))}</Heading>);
    } else if (/^[-*] /.test(lines[i])) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^[-*] /.test(lines[i])) items.push(<li key={i}>{inline(lines[i++].slice(2))}</li>);
      blocks.push(<ul key={key}>{items}</ul>);
    } else if (!lines[i].trim()) {
      i++;
    } else {
      const para = [lines[i++]];
      while (i < lines.length && lines[i].trim() && !/^(```|#{1,3} |[-*] )/.test(lines[i])) para.push(lines[i++]);
      blocks.push(<p className="pre" key={key}>{inline(para.join("\n"))}</p>);
    }
  }
  return <div className="rich">{blocks}</div>;
}
