#include "tree_sitter/parser.h"

enum TokenType { TYPE_TOKEN, CODE_BLOCK_LINE, SLASH, DEFAULT_EXPRESSION };

void *tree_sitter_jsdoc_external_scanner_create() { return NULL; }

void tree_sitter_jsdoc_external_scanner_destroy(void *payload) {}

unsigned tree_sitter_jsdoc_external_scanner_serialize(void *payload, char *buffer) { return 0; }

void tree_sitter_jsdoc_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {}

// Bounds the rescanning that an unbalanced brace can cause. ~keep
#define MAX_TYPE_LINES 500

// Skip the margin of a continuation line, and report whether the type can still go on after it. ~keep
static bool scan_line_margin(TSLexer *lexer) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        lexer->advance(lexer, false);
    }
    while (lexer->lookahead == '*') {
        lexer->advance(lexer, false);
        if (lexer->lookahead == '/') {
            return false;
        }
    }
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        lexer->advance(lexer, false);
    }
    // A line that starts a tag means the brace was never closed
    return lexer->lookahead != '@';
}

// Scan to the next balanced `}` character.
static bool scan_for_type(TSLexer *lexer) {
    unsigned depth = 0;
    unsigned lines = 0;
    while (!lexer->eof(lexer)) {
        switch (lexer->lookahead) {
            case '{':
                depth++;
                break;
            case '}':
                if (depth == 0) {
                    return true;
                }
                depth--;
                break;
            case '*':
                lexer->advance(lexer, false);
                if (lexer->lookahead == '/') {
                    return false;
                }
                continue;
            case '\n':
                lexer->advance(lexer, false);
                if (++lines > MAX_TYPE_LINES || !scan_line_margin(lexer)) {
                    return false;
                }
                continue;
            case '\0':
                return false;
            default:;
        }
        lexer->advance(lexer, false);
    }
    return false;
}

// A `/` in prose, as in `{a} / {b}`: one followed by a blank and more text, or by `{`. The `/` that ends the comment has
// nothing after it, and the one in a path such as `module:a/b` has a name after it. ~keep
static bool scan_slash(TSLexer *lexer) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        lexer->advance(lexer, true);
    }
    if (lexer->lookahead != '/') {
        return false;
    }
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    lexer->result_symbol = SLASH;
    if (lexer->lookahead == '{') {
        return true;
    }
    if (lexer->lookahead != ' ' && lexer->lookahead != '\t') {
        return false;
    }
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        lexer->advance(lexer, false);
    }
    return !lexer->eof(lexer) && lexer->lookahead != '\n' && lexer->lookahead != '\r';
}

// Spaces around these leave a name one name, which the grammar reads
static bool joins_names(int32_t c) { return c == '.' || c == '#' || c == '~' || c == ':'; }

// A default value with spaces in it, such as `list.length - 1`, up to the `]` that closes the optional name. Names,
// numbers, strings and arrays are left to the grammar. ~keep
static bool scan_default_expression(TSLexer *lexer) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        lexer->advance(lexer, true);
    }
    int32_t first = lexer->lookahead;
    if (first == '"' || first == '\'' || first == '{' || first == '[' || first == ']') {
        return false;
    }
    unsigned depth = 0;
    bool space = false;
    bool spaced = false;
    int32_t previous = first;
    while (!lexer->eof(lexer) && lexer->lookahead != '\n' && lexer->lookahead != '\r') {
        if (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            space = true;
            lexer->advance(lexer, false);
            continue;
        }
        if (lexer->lookahead == ']') {
            if (depth == 0) {
                lexer->result_symbol = DEFAULT_EXPRESSION;
                return spaced;
            }
            depth--;
        } else if (lexer->lookahead == '[') {
            depth++;
        }
        spaced |= space && !joins_names(previous) && !joins_names(lexer->lookahead);
        space = false;
        previous = lexer->lookahead;
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
    }
    return false;
}

bool tree_sitter_jsdoc_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    if (valid_symbols[TYPE_TOKEN] && scan_for_type(lexer)) {
        lexer->result_symbol = TYPE_TOKEN;
        lexer->mark_end(lexer);
        return true;
    }

    if (valid_symbols[DEFAULT_EXPRESSION] && !valid_symbols[TYPE_TOKEN]) {
        return scan_default_expression(lexer);
    }

    if (valid_symbols[SLASH]) {
        return scan_slash(lexer);
    }

    return false;
}
