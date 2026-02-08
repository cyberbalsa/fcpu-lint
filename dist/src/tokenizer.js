"use strict";
// Tokenizer matching compiler.lua:25-43
// 1. Replace first ';' with '#'
// 2. Split on '#' to extract comment
// 3. Split remaining on whitespace
Object.defineProperty(exports, "__esModule", { value: true });
exports.tokenize = tokenize;
function tokenize(str) {
    const result = [];
    // Replace first ';' with '#' (matching Lua: str = string.gsub(str, ';', '#', 1))
    let line = str.replace(';', '#');
    // Split on '#' to extract comment
    let comment;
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
//# sourceMappingURL=tokenizer.js.map