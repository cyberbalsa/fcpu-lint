import { ASTLine } from './types.js';
declare class ParseError extends Error {
    constructor(message: string);
}
declare function parse(tokens: string[]): ASTLine;
export declare function compile(text: string): {
    ast: ASTLine[];
    lines: string[];
};
export { parse, ParseError };
