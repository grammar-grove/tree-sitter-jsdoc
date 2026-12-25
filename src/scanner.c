#include "tree_sitter/parser.h"

enum TokenType { TYPE_TOKEN };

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

bool tree_sitter_jsdoc_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    if (valid_symbols[TYPE_TOKEN] && scan_for_type(lexer)) {
        lexer->result_symbol = TYPE_TOKEN;
        lexer->mark_end(lexer);
        return true;
    }

    return false;
}
