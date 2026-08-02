#include "tree_sitter/parser.h"
#include <string.h>

enum TokenType {
  DECL_BOUNDARY,
  LINE_BOUNDARY,
};

void *tree_sitter_emet_external_scanner_create(void) { return NULL; }
void tree_sitter_emet_external_scanner_destroy(void *payload) {}
unsigned tree_sitter_emet_external_scanner_serialize(void *payload, char *buffer) { return 0; }
void tree_sitter_emet_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {}

static bool is_horizontal_space(int32_t c) { return c == ' ' || c == '\t' || c == '\r'; }

static bool is_word_char(int32_t c) {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
}

#define LONGEST_HEADER_KEYWORD 6

static bool header_keyword_follows(TSLexer *lexer) {
  for (;;) {
    while (is_horizontal_space(lexer->lookahead) || lexer->lookahead == '\n') {
      lexer->advance(lexer, true);
    }
    if (lexer->lookahead != '-') break;
    lexer->advance(lexer, true);
    if (lexer->lookahead != '-') return false;
    while (!lexer->eof(lexer) && lexer->lookahead != '\n') lexer->advance(lexer, true);
    if (lexer->eof(lexer)) return false;
  }

  char word[LONGEST_HEADER_KEYWORD + 1];
  unsigned length = 0;
  while (length < LONGEST_HEADER_KEYWORD && lexer->lookahead >= 'a' && lexer->lookahead <= 'z') {
    word[length++] = (char)lexer->lookahead;
    lexer->advance(lexer, true);
  }
  word[length] = '\0';

  if (is_word_char(lexer->lookahead)) return false;
  return strcmp(word, "module") == 0 || strcmp(word, "import") == 0;
}

bool tree_sitter_emet_external_scanner_scan(void *payload, TSLexer *lexer,
                                             const bool *valid_symbols) {
  if (!valid_symbols[DECL_BOUNDARY] && !valid_symbols[LINE_BOUNDARY]) return false;

  bool saw_newline = false;

  for (;;) {
    if (lexer->eof(lexer)) break;
    int32_t c = lexer->lookahead;
    if (c == '\n') {
      saw_newline = true;
      lexer->advance(lexer, true);
    } else if (is_horizontal_space(c)) {
      lexer->advance(lexer, true);
    } else {
      break;
    }
  }

  if (!saw_newline) return false;

  bool at_column_zero = lexer->eof(lexer) || lexer->get_column(lexer) == 0;

  lexer->mark_end(lexer);

  if (at_column_zero && header_keyword_follows(lexer)) return false;

  if (valid_symbols[DECL_BOUNDARY] && at_column_zero) {
    lexer->result_symbol = DECL_BOUNDARY;
    return true;
  }

  if (valid_symbols[LINE_BOUNDARY]) {
    lexer->result_symbol = LINE_BOUNDARY;
    return true;
  }

  return false;
}
