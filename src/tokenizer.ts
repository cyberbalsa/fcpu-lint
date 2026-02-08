// Tokenizer matching compiler.lua:25-43
// 1. Replace first ';' with '#'
// 2. Split on '#' to extract comment
// 3. Split remaining on whitespace

export function tokenize(str: string): string[] {
  const result: string[] = [];

  // Replace first ';' with '#' (matching Lua: str = string.gsub(str, ';', '#', 1))
  let line = str.replace(';', '#');

  // Split on '#' to extract comment
  let comment: string | undefined;
  const hashIdx = line.indexOf('#');
  if (hashIdx !== -1) {
    comment = line.substring(hashIdx);
    line = line.substring(0, hashIdx);
  }

  // Split remaining on whitespace (matching Lua: string.gmatch(str, '%S+'))
  const tokens = line.match(/\S+/g);
  if (tokens) {
    result.push(...tokens);
  }

  // Append comment as a single token
  if (comment) {
    result.push(comment);
  }

  return result;
}
