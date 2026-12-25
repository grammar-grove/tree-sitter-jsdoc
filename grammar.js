/**
 * @file JSDoc grammar for tree-sitter
 * @author Max Brunsfeld <maxbrunsfeld@gmail.com>
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

module.exports = grammar({
  name: "jsdoc",

  externals: ($) => [$.type, $.code_block_line, $._slash, $._default_expression],

  extras: (_) => [
    token(
      choice(
        // Skip over stars at the beginnings of lines
        seq(/\n/, /[ \t]*/, repeat(seq("*", /[ \t]*/))),
        // Skip over stars not preceded by a newline, e.g. the closing star of
        // `/** @internal */` (https://github.com/tree-sitter/tree-sitter-jsdoc/issues/34)
        seq(/[ \t]*/, repeat1(seq("*", /[ \t]*/))),
        /\s/,
      ),
    ),
  ],

  supertypes: ($) => [$.expression],

  rules: {
    document: ($) =>
      seq(
        $._begin,
        // Only the leading description may start with an inline tag: after a tag name, `{` opens a type
        optional(choice($.description, alias($._inline_first_description, $.description))),
        repeat($.tag),
        $._end,
      ),

    description: ($) =>
      choice(
        seq(
          choice($._text, $.code_block),
          repeat(choice($._text, $.inline_tag, $._inline_tag_false_positive, $.code_block)),
        ),
      ),

    _inline_first_description: ($) =>
      seq(
        choice($.inline_tag, $._inline_tag_false_positive),
        repeat(choice($._text, $.inline_tag, $._inline_tag_false_positive, $.code_block)),
      ),

    tag: ($) =>
      choice(
        // type, name, and description
        seq(
          alias($.tag_name_with_argument, $.tag_name),
          optional(
            choice(
              seq(
                "{",
                $.type,
                "}",
                optional(choice($.expression, $.optional_identifier)),
                optional($._any_description),
              ),
              seq(choice($.expression, $.optional_identifier), optional($._any_description)),
              $.description,
            ),
          ),
        ),

        // type and description
        seq(
          alias($.tag_name_with_type, $.tag_name),
          optional(choice(seq("{", $.type, "}", optional($._any_description)), $.description)),
        ),

        // `@import` takes an ES import clause and a module specifier
        seq(
          alias($.tag_name_import, $.tag_name),
          optional(
            seq(
              choice(seq($.identifier, optional(seq(",", $._import_bindings))), $._import_bindings),
              "from",
              $.string,
              optional($._any_description),
            ),
          ),
        ),

        // description only
        seq($.tag_name, optional($._any_description)),
      ),

    // Where a `{` cannot open a type, the description may start with a brace or an inline tag
    _any_description: ($) => choice($.description, alias($._inline_first_description, $.description)),

    // `{ a, b as c }` or `* as ns`
    _import_bindings: ($) =>
      choice(
        seq("{", $.type, "}"),
        // The `*` has to outrank the leading-asterisk extra, which also matches the blank before it
        seq(alias(token(prec(1, /[ \t]*\*[ \t]*/)), "*"), "as", $.identifier),
      ),

    tag_name_import: (_) => "@import",

    string: (_) => token(choice(seq("'", /[^'\n]*/, "'"), seq('"', /[^"\n]*/, '"'))),

    inline_tag: ($) => seq("{", $.tag_name, choice($.description, alias($._at_description, $.description)), "}"),

    // `{@link @scope/name}`: inside an inline tag, a word starting with `@` is not a tag
    _at_description: ($) =>
      seq($._at_text, repeat(choice($._text, $.inline_tag, $._inline_tag_false_positive, $.code_block))),

    _at_text: (_) => token(/@[^*{}\s][^*{}\n]*([^*/{}\n][^*{}\n]*\*+)*/),

    _inline_tag_false_positive: (_) => token(prec.left(1, /\{(([^@}\n*]|\*+[^*@}\n\/])+\}?|\}|\r?\n)/)),

    tag_name_with_argument: (_) =>
      token(
        choice(
          "@access",
          "@alias",
          "@api",
          "@arg",
          "@argument",
          "@augments",
          "@borrows",
          "@callback",
          "@const",
          "@constant",
          "@constructor",
          "@event",
          "@exports",
          "@external",
          "@extends",
          "@fires",
          "@function",
          "@member",
          "@mixes",
          "@name",
          "@namespace",
          "@param",
          "@property",
          "@prop",
          "@satisfies",
          "@template",
          "@typedef",
          "@var",
        ),
      ),

    tag_name_with_type: (_) =>
      token(
        choice(
          "@define",
          "@enum",
          "@implements",
          "@package",
          "@private",
          "@protected",
          "@public",
          "@return",
          "@returns",
          "@this",
          "@throw",
          "@throws",
          "@type",
          "@yield",
          "@yields",
        ),
      ),

    tag_name: (_) => /@[a-zA-Z_]+/,

    expression: ($) =>
      choice(
        $.identifier,
        $.number,
        $.member_expression,
        $.path_expression,
        $.qualified_expression,
        $.array_expression,
      ),

    qualified_expression: ($) => prec(1, seq($.identifier, ":", $.expression)),

    path_expression: ($) => prec(2, seq($.identifier, token.immediate(prec(1, "/")), $.identifier)),

    member_expression: ($) => seq($.expression, choice(".", "#", "~"), choice($.identifier, $.qualified_expression)),

    array_expression: ($) => seq("[", commaSep($.expression), "]"),

    code_block: ($) => seq("```", optional($.code_block_language), repeat($.code_block_line), "```"),

    code_block_language: (_) => /[a-z]+/,

    // Anything up to the fence, including single and double backticks
    code_block_line: (_) => /([^`\n]|``?[^`\n])+(``?)?/,

    optional_identifier: ($) =>
      prec(
        1,
        seq(
          "[",
          choice($.identifier, $.member_expression),
          optional(
            seq(
              "=",
              field("value", choice($.expression, $.string, $.literal, alias($._default_expression, $.literal))),
            ),
          ),
          "]",
        ),
      ),

    // A default value that is not a name, number, array or string
    literal: (_) => token(choice(/\{[^{}\n]*\}/, /-\d+(\.\d+)?/)),

    identifier: (_) => /[a-zA-Z_$][a-zA-Z_$0-9]*/,

    // https://github.com/tree-sitter/tree-sitter-javascript/blob/22da14e17db59c35aae2b9da2728337c301ce741/grammar.js#L1096
    number: (_) => {
      const hexLiteral = seq(choice("0x", "0X"), /[\da-fA-F](_?[\da-fA-F])*/);

      const decimalDigits = /\d(_?\d)*/;
      const signedInteger = seq(optional(choice("-", "+")), decimalDigits);
      const exponentPart = seq(choice("e", "E"), signedInteger);

      const binaryLiteral = seq(choice("0b", "0B"), /[0-1](_?[0-1])*/);

      const octalLiteral = seq(choice("0o", "0O"), /[0-7](_?[0-7])*/);

      const bigintLiteral = seq(choice(hexLiteral, binaryLiteral, octalLiteral, decimalDigits), "n");

      const decimalIntegerLiteral = choice(
        "0",
        seq(optional("0"), /[1-9]/, optional(seq(optional("_"), decimalDigits))),
      );

      const decimalLiteral = choice(
        seq(decimalIntegerLiteral, ".", optional(decimalDigits), optional(exponentPart)),
        seq(".", decimalDigits, optional(exponentPart)),
        seq(decimalIntegerLiteral, exponentPart),
        decimalDigits,
      );

      return token(choice(hexLiteral, decimalLiteral, binaryLiteral, octalLiteral, bigintLiteral));
    },
    _text: ($) =>
      choice(
        token(prec(-1, /[^*{}@\s][^*{}\n]*([^*/{}\n][^*{}\n]*\*+)*/)),
        // A line starting with `/` has to outrank the `/` that ends the comment
        token(/\/[^*{}\s][^*{}\n]*([^*/{}\n][^*{}\n]*\*+)*/),
        // A `/` with text after it, which the scanner tells from the one that ends the comment
        $._slash,
        // A closing brace with no opening one; inside an inline tag the closing `}` outranks it
        token(prec(-1, "}")),
      ),

    _begin: (_) => seq("/", repeat("*")),

    _end: (_) => "/",
  },
});

/**
 * Creates a rule to optionally match one or more of the rules separated by a comma
 *
 * @param {Rule} rule
 *
 * @returns {ChoiceRule}
 */
function commaSep(rule) {
  return optional(commaSep1(rule));
}

/**
 * Creates a rule to match one or more of the rules separated by a comma
 *
 * @param {Rule} rule
 *
 * @returns {SeqRule}
 */
function commaSep1(rule) {
  return seq(rule, repeat(seq(",", rule)));
}
