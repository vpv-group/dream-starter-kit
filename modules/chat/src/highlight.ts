/**
 * Colors for code on a phone: comments, strings, numbers and keywords. A
 * small tokenizer, not a parser; the web's editor keeps its full one. Pure,
 * so it is unit-tested.
 */
export type TokenKind = "plain" | "comment" | "string" | "number" | "keyword";

export interface Token {
  kind: TokenKind;
  text: string;
}

const KEYWORDS = new Set(
  (
    "and as assert async await break case catch class const continue def del " +
    "delete do elif else enum except export extends false False finally for " +
    "from func function global if implements import in instanceof interface " +
    "is lambda let match new nil None not null or pass private protected " +
    "public raise return self static struct super switch this throw true " +
    "True try type typeof undefined var void while with yield " +
    "select insert update from where join group order by limit create table " +
    "SELECT INSERT UPDATE FROM WHERE JOIN GROUP ORDER BY LIMIT CREATE TABLE"
  ).split(" "),
);

// Comments with #, // and block marks; "--" only for SQL. Every part is read
// in one pass, and an unfinished string or comment runs to its line's end.
const hashComments = /^(py|python|sh|bash|shell|zsh|rb|ruby|ya?ml|toml|r)$/i;
const sql = /^sql$/i;

const STRING =
  "\"\"\"[\\s\\S]*?(?:\"\"\"|$)|'''[\\s\\S]*?(?:'''|$)|\"(?:\\\\.|[^\"\\\\\\n])*\"?|'(?:\\\\.|[^'\\\\\\n])*'?|`(?:\\\\.|[^`\\\\])*`?";
const NUMBER = "\\b\\d[\\d_]*(?:\\.\\d+)?(?:[eE][+-]?\\d+)?\\b";
const WORD = "[A-Za-z_$][\\w$]*";

export function highlight(code: string, language = ""): Token[] {
  const comment = hashComments.test(language)
    ? "#[^\\n]*"
    : sql.test(language)
      ? "--[^\\n]*|/\\*[\\s\\S]*?(?:\\*/|$)"
      : "//[^\\n]*|/\\*[\\s\\S]*?(?:\\*/|$)";
  const pattern = new RegExp(
    `(${comment})|(${STRING})|(${NUMBER})|(${WORD})`,
    "g",
  );
  const tokens: Token[] = [];
  const push = (kind: TokenKind, text: string) => {
    if (!text) return;
    const last = tokens[tokens.length - 1];
    if (last?.kind === kind) last.text += text;
    else tokens.push({ kind, text });
  };
  let at = 0;
  for (const match of code.matchAll(pattern)) {
    push("plain", code.slice(at, match.index));
    const text = match[0];
    push(
      match[1]
        ? "comment"
        : match[2]
          ? "string"
          : match[3]
            ? "number"
            : KEYWORDS.has(text)
              ? "keyword"
              : "plain",
      text,
    );
    at = match.index + text.length;
  }
  push("plain", code.slice(at));
  return tokens;
}
