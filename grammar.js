const PREC = {
  or: 2,
  and: 3,
  compare: 4,
  append: 5,
  add: 6,
  mul: 7,
  power: 8,
  apply: 10,
  access: 11,
};

module.exports = grammar({
  name: 'emet',

  extras: ($) => [/\s/, $.comment],

  externals: ($) => [
    $._decl_boundary,
    $._line_boundary,
    $._block_open,
    $._block_close,
    $._layout_recovery,
  ],

  word: ($) => $.lower_identifier,

  // NOTE: `Limesurvey.Database.config` and `Limesurvey.Database.Config` are the
  // same tokens until the segment after the last dot, one token past the single
  // lookahead an LR parser gets at the dot. GLR keeps "extend the dotted name"
  // and "stop, and let `qualified_identifier` take this dot" both alive until
  // the case of that segment settles it.
  conflicts: ($) => [[$._dotted_upper_identifier]],

  rules: {
    source_file: ($) =>
      seq(
        optional($.module_header),
        repeat($.import_declaration),
        optional($._decl_boundary),
        optional(
          seq($._declaration, repeat(seq($._decl_boundary, $._declaration))),
        ),
      ),

    comment: ($) => token(seq('--', /.*/)),

    module_header: ($) =>
      seq('module', field('name', $.module_name), $.module_exposing),

    module_exposing: ($) =>
      seq('exposing', '(', choice('..', commaSep1($._exposed)), ')'),

    import_declaration: ($) =>
      seq(
        'import',
        field('module', $.module_name),
        optional(seq('as', field('alias', $.module_name))),
        optional($.import_exposing),
      ),

    import_exposing: ($) => seq('exposing', '(', commaSep1($._exposed), ')'),

    _exposed: ($) => choice($.exposed_value, $.exposed_type),

    exposed_value: ($) => $.lower_identifier,

    exposed_type: ($) =>
      seq($.upper_identifier, optional($.exposed_constructors)),

    exposed_constructors: ($) => seq('(', '..', ')'),

    module_name: ($) => $._dotted_upper_identifier,

    _declaration: ($) =>
      choice($.type_declaration, $.type_signature, $.value_declaration),

    type_declaration: ($) =>
      seq(
        'type',
        field('name', $.type_constructor),
        field('parameters', repeat($.type_variable)),
        '=',
        sepBy('|', $.variant),
      ),

    variant: ($) =>
      prec.right(
        PREC.apply,
        seq(field('name', $.constructor), field('fields', repeat($._type_atom))),
      ),

    type_signature: ($) =>
      seq(field('name', $.lower_identifier), ':', field('type', $._type)),

    value_declaration: ($) =>
      seq(
        field('name', $.lower_identifier),
        field('parameters', repeat($._pattern_atom)),
        '=',
        field('body', $._expression),
      ),

    // ---------------------------------------------------------------- types
    _type: ($) => choice($.function_type, $._type_application),

    function_type: ($) =>
      prec.right(seq($._type_application, '->', $._type)),

    _type_application: ($) =>
      choice($.type_application, $._type_atom),

    type_application: ($) =>
      prec.left(
        PREC.apply,
        seq($._type_application, $._type_atom),
      ),

    _type_atom: ($) =>
      choice(
        $.type_constructor,
        $.type_variable,
        $.record_type,
        $.parenthesized_type,
      ),

    parenthesized_type: ($) => seq('(', $._type, ')'),

    type_constructor: ($) => $._dotted_upper_identifier,
    type_variable: ($) => $.lower_identifier,

    record_type: ($) =>
      seq(
        '{',
        optional(seq(field('base', $.type_variable), '|')),
        commaSep($.field_type),
        '}',
      ),

    field_type: ($) =>
      seq(field('name', $.lower_identifier), ':', field('type', $._type)),

    // ---------------------------------------------------------- expressions
    _expression: ($) => choice($.binary_expression, $._application),

    binary_expression: ($) => {
      const table = [
        [prec.right, PREC.power, '^'],
        [prec.left, PREC.mul, choice('*', '//', '/')],
        [prec.left, PREC.add, choice('+', '-')],
        [prec.right, PREC.append, '++'],
        [prec.left, PREC.compare, choice('==', '/=', '<=', '>=', '<', '>')],
        [prec.right, PREC.and, '&&'],
        [prec.right, PREC.or, '||'],
      ];
      return choice(
        ...table.map(([fn, precedence, operator]) =>
          fn(
            precedence,
            seq(
              field('left', $._expression),
              field('operator', alias(operator, $.operator)),
              field('right', $._expression),
            ),
          ),
        ),
      );
    },

    _application: ($) => choice($.application, $._expression_atom),

    application: ($) =>
      prec.left(
        PREC.apply,
        seq(
          field('function', $._application),
          field('argument', $._expression_atom),
        ),
      ),

    _expression_atom: ($) =>
      choice(
        $.field_access,
        $._simple_atom,
      ),

    field_access: ($) =>
      prec.left(
        PREC.access,
        seq($._simple_atom, repeat1(seq('.', field('field', $.lower_identifier)))),
      ),

    _simple_atom: ($) =>
      choice(
        $.let_expression,
        $.if_expression,
        $.case_expression,
        $.lambda,
        $.record_expression,
        $.record_update,
        $.list_expression,
        $.parenthesized_expression,
        $.string,
        $.number,
        $.builtin,
        $.constructor,
        $.qualified_identifier,
        $.variable,
      ),

    parenthesized_expression: ($) => seq('(', $._expression, ')'),

    let_expression: ($) =>
      seq(
        'let',
        $._block_open,
        $.value_declaration,
        repeat(seq($._line_boundary, $.value_declaration)),
        $._block_close,
        'in',
        field('body', $._expression),
      ),

    if_expression: ($) =>
      seq(
        'if',
        field('condition', $._expression),
        'then',
        field('consequence', $._expression),
        'else',
        field('alternative', $._expression),
      ),

    case_expression: ($) =>
      prec.right(
        seq(
          'case',
          field('value', $._expression),
          'of',
          $._block_open,
          $.case_arm,
          repeat(seq($._line_boundary, $.case_arm)),
          $._block_close,
        ),
      ),

    case_arm: ($) =>
      seq(
        field('pattern', $._pattern),
        '->',
        field('body', $._expression),
      ),

    lambda: ($) =>
      seq(
        '\\',
        field('parameters', repeat1($._pattern_atom)),
        '->',
        field('body', $._expression),
      ),

    record_expression: ($) =>
      seq('{', commaSep($.field_assignment), '}'),

    record_update: ($) =>
      seq(
        '{',
        field('base', $._expression),
        '|',
        commaSep1($.field_assignment),
        '}',
      ),

    field_assignment: ($) =>
      seq(field('name', $.lower_identifier), '=', field('value', $._expression)),

    list_expression: ($) =>
      seq('[', commaSep($._expression), ']'),

    // ------------------------------------------------------------- patterns
    _pattern: ($) => choice($.constructor_pattern, $._pattern_atom),

    constructor_pattern: ($) =>
      prec.left(
        PREC.apply,
        seq(field('constructor', $.constructor), repeat1($._pattern_atom)),
      ),

    _pattern_atom: ($) =>
      choice(
        $.constructor,
        $.variable,
        $.wildcard_pattern,
        $.record_expression,
        $.list_expression,
        $.string,
        $.number,
        seq('(', $._pattern, ')'),
      ),

    wildcard_pattern: ($) => '_',

    // ---------------------------------------------------------- identifiers
    builtin: ($) =>
      choice(
        'aptPackage',
        'systemdService',
        'file',
        'directory',
        'symlink',
        'lineInFile',
        'scroll',
        'rollback',
        'keep',
        'retry',
      ),

    qualified_identifier: ($) =>
      seq(
        field('module', $._dotted_upper_identifier),
        token.immediate('.'),
        field('name', token.immediate(/[a-z][a-zA-Z0-9_]*/)),
      ),

    constructor: ($) => $._dotted_upper_identifier,
    variable: ($) => $.lower_identifier,

    // The one spelling behind a nested module name (`Limesurvey.Database`), a
    // qualified type (golem ADR 0049), and a qualified constructor (ADR 0051).
    // NOTE: both `token.immediate`s are the adjacency rule the compiler enforces
    // by comparing spans — `A.B` is one name, `A . B` is two tokens it has no
    // meaning for. Relaxing either one highlights code the compiler rejects.
    _dotted_upper_identifier: ($) =>
      seq(
        $.upper_identifier,
        repeat(seq(token.immediate('.'), $._adjacent_upper_identifier)),
      ),

    // NOTE: the alias makes a segment after a dot indistinguishable from a
    // plain one in the tree, so `node-types.json` gains no node type and a
    // query written for `(constructor (upper_identifier))` keeps matching
    // however many segments the name turned out to have.
    _adjacent_upper_identifier: ($) =>
      alias(token.immediate(/[A-Z][a-zA-Z0-9_]*/), $.upper_identifier),

    lower_identifier: ($) => /[a-z][a-zA-Z0-9_]*/,
    upper_identifier: ($) => /[A-Z][a-zA-Z0-9_]*/,

    // --------------------------------------------------------------- number
    number: ($) => token(seq(/[0-9]+/, optional(seq('.', /[0-9]+/)))),

    // --------------------------------------------------------------- string
    string: ($) =>
      seq(
        '"',
        repeat(
          choice(
            $.string_content,
            $.escape_sequence,
            $.interpolation,
          ),
        ),
        '"',
      ),

    string_content: ($) =>
      choice(
        token.immediate(prec(1, /[^"\\$]+/)),
        token.immediate('$'),
      ),

    escape_sequence: ($) => token.immediate(/\\./),

    interpolation: ($) =>
      seq(
        alias(token.immediate('${'), $.interpolation_start),
        $._expression,
        alias('}', $.interpolation_end),
      ),
  },
});

function sepBy(sep, rule) {
  return seq(rule, repeat(seq(sep, rule)));
}

function commaSep(rule) {
  return optional(commaSep1(rule));
}

function commaSep1(rule) {
  return seq(rule, repeat(seq(',', rule)));
}
