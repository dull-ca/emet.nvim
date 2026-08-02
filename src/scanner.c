#include "tree_sitter/alloc.h"
#include "tree_sitter/parser.h"
#include <string.h>

enum TokenType {
  DECL_BOUNDARY,
  LINE_BOUNDARY,
  BLOCK_OPEN,
  BLOCK_CLOSE,
  LAYOUT_RECOVERY,
};

#define MAX_BLOCK_DEPTH 128
#define LONGEST_LEADING_WORD 6

typedef struct {
  uint16_t columns[MAX_BLOCK_DEPTH];
  uint8_t depth;
} LayoutStack;

typedef struct {
  bool at_eof;
  uint32_t column;
  char word[LONGEST_LEADING_WORD + 1];
} NextToken;

void *tree_sitter_emet_external_scanner_create(void) {
  return ts_calloc(1, sizeof(LayoutStack));
}

void tree_sitter_emet_external_scanner_destroy(void *payload) { ts_free(payload); }

unsigned tree_sitter_emet_external_scanner_serialize(void *payload, char *buffer) {
  LayoutStack *stack = (LayoutStack *)payload;
  unsigned size = stack->depth * sizeof(uint16_t);
  memcpy(buffer, stack->columns, size);
  return size;
}

void tree_sitter_emet_external_scanner_deserialize(void *payload, const char *buffer,
                                                   unsigned length) {
  LayoutStack *stack = (LayoutStack *)payload;
  stack->depth = 0;
  if (length == 0) return;
  unsigned depth = length / sizeof(uint16_t);
  if (depth > MAX_BLOCK_DEPTH) depth = MAX_BLOCK_DEPTH;
  memcpy(stack->columns, buffer, depth * sizeof(uint16_t));
  stack->depth = (uint8_t)depth;
}

static bool is_horizontal_space(int32_t c) { return c == ' ' || c == '\t' || c == '\r'; }

static bool is_word_char(int32_t c) {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
}

static void skip_blank_space(TSLexer *lexer) {
  while (!lexer->eof(lexer) &&
         (lexer->lookahead == '\n' || is_horizontal_space(lexer->lookahead))) {
    lexer->advance(lexer, true);
  }
}

static void survey_next_token(TSLexer *lexer, NextToken *next) {
  next->at_eof = false;
  next->column = 0;
  next->word[0] = '\0';

  for (;;) {
    if (lexer->eof(lexer)) {
      next->at_eof = true;
      return;
    }
    int32_t c = lexer->lookahead;
    if (c == '\n' || is_horizontal_space(c)) {
      lexer->advance(lexer, true);
      continue;
    }

    next->column = lexer->get_column(lexer);

    if (c == '-') {
      lexer->advance(lexer, true);
      if (lexer->lookahead != '-') return;
      while (!lexer->eof(lexer) && lexer->lookahead != '\n') lexer->advance(lexer, true);
      continue;
    }

    if (c >= 'a' && c <= 'z') {
      unsigned length = 0;
      while (length < LONGEST_LEADING_WORD && lexer->lookahead >= 'a' && lexer->lookahead <= 'z') {
        next->word[length++] = (char)lexer->lookahead;
        lexer->advance(lexer, true);
      }
      next->word[length] = '\0';
      if (is_word_char(lexer->lookahead)) next->word[0] = '\0';
    }
    return;
  }
}

static bool starts_header_line(const NextToken *next) {
  return next->column == 0 &&
         (strcmp(next->word, "module") == 0 || strcmp(next->word, "import") == 0);
}

static bool closes_layout_keyword(const NextToken *next) { return strcmp(next->word, "in") == 0; }

bool tree_sitter_emet_external_scanner_scan(void *payload, TSLexer *lexer,
                                             const bool *valid_symbols) {
  LayoutStack *stack = (LayoutStack *)payload;

  if (valid_symbols[LAYOUT_RECOVERY]) return false;

  if (valid_symbols[BLOCK_OPEN]) {
    skip_blank_space(lexer);
    lexer->mark_end(lexer);
    if (stack->depth >= MAX_BLOCK_DEPTH) return false;

    NextToken next;
    survey_next_token(lexer, &next);
    if (next.at_eof) return false;

    uint32_t column = next.column > UINT16_MAX ? UINT16_MAX : next.column;
    stack->columns[stack->depth++] = (uint16_t)column;
    lexer->result_symbol = BLOCK_OPEN;
    return true;
  }

  if (!valid_symbols[BLOCK_CLOSE] && !valid_symbols[LINE_BOUNDARY] &&
      !valid_symbols[DECL_BOUNDARY]) {
    return false;
  }

  skip_blank_space(lexer);
  lexer->mark_end(lexer);

  NextToken next;
  survey_next_token(lexer, &next);

  if (valid_symbols[BLOCK_CLOSE] && stack->depth > 0) {
    uint16_t block_column = stack->columns[stack->depth - 1];
    if (next.at_eof || next.column < block_column || closes_layout_keyword(&next)) {
      stack->depth--;
      lexer->result_symbol = BLOCK_CLOSE;
      return true;
    }
  }

  if (next.at_eof) return false;

  if (starts_header_line(&next)) return false;

  if (valid_symbols[DECL_BOUNDARY] && next.column == 0) {
    stack->depth = 0;
    lexer->result_symbol = DECL_BOUNDARY;
    return true;
  }

  if (valid_symbols[LINE_BOUNDARY] && stack->depth > 0 &&
      next.column == stack->columns[stack->depth - 1]) {
    lexer->result_symbol = LINE_BOUNDARY;
    return true;
  }

  return false;
}
