// Testing Library's queries that find an element by its words; a test finds it by its test id.
const QUERY = '(?:get|getAll|query|queryAll|find|findAll)By';
const WORDS = ['Text', 'LabelText', 'PlaceholderText', 'Title', 'AltText', 'DisplayValue'];
const BY_WORDS = new RegExp(`^${QUERY}(?:${WORDS.join('|')})$`);
const BY_ROLE = new RegExp(`^${QUERY}Role$`);
// Tests find an element by its BEM class (tests/web/support/elements.ts), never by a test id.
const BY_TEST_ID = new RegExp(`^${QUERY}TestId$`);
const TEST_ID = 'data-testid';

const ROLE_WORDS = new Set(['name', 'description']);

const WORD_MATCHERS = new Set([
  'toHaveTextContent', 'toHaveAccessibleName', 'toHaveAccessibleDescription',
  'toHaveAccessibleErrorMessage',
]);

// The attributes that hold what the person reads or hears.
const WORD_ATTRIBUTES = new Set([
  'aria-label', 'aria-description', 'aria-valuetext', 'title', 'placeholder', 'alt', 'data-tip',
]);

const EQUALITY = new Set(['toBe', 'toEqual', 'toStrictEqual', 'toContain', 'toMatch']);
const TEXT_PROPERTIES = new Set(['textContent', 'innerText']);
// The tests' own helper that reads an element's tip (tests/web/support/tips.ts).
const TIP_READER = 'tipOf';

const propertyName = (callee) => {
  if (callee.type === 'Identifier') {
    return callee.name;
  }

  if (callee.type === 'MemberExpression' && callee.property.type === 'Identifier') {
    return callee.property.name;
  }

  return null;
};

const LETTER = /\p{L}/u;

// Words written into the test: a string, a template or a pattern with a letter in it. Numbers,
// signs and '' (empty) are not words; a pattern's escapes (\d, \s) are not letters.
const isWording = (node) => {
  if (node?.type === 'Literal') {
    const text = node.regex ? node.regex.pattern.replace(/\\./g, '') : node.value;

    return typeof text === 'string' && LETTER.test(text);
  }

  return node?.type === 'TemplateLiteral'
    && node.quasis.some((quasi) => LETTER.test(quasi.value.cooked ?? ''));
};

// The value given to `expect(…)` at the start of a chain such as `expect(x).not.toBe(…)`.
const expected = (callee) => {
  if (callee.type === 'MemberExpression') {
    return expected(callee.object);
  }

  if (callee.type === 'CallExpression' && propertyName(callee.callee) === 'expect') {
    return callee.arguments[0] ?? null;
  }

  return null;
};

const isWordsRead = (node) => {
  if (!node) {
    return false;
  }

  if (node.type === 'CallExpression') {
    return propertyName(node.callee) === TIP_READER;
  }

  if (node.type === 'ChainExpression') {
    return isWordsRead(node.expression);
  }

  return node.type === 'MemberExpression' && node.property.type === 'Identifier'
    && TEXT_PROPERTIES.has(node.property.name);
};

const roleWords = (options) => (options?.type === 'ObjectExpression' ? options.properties : [])
  .filter((property) => property.type === 'Property' && !property.computed
    && ROLE_WORDS.has(property.key.name ?? property.key.value));

const noUiWording = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      query: 'Find the element by its data-testid, not by its words ({{query}}).',
      role: 'Find the element by its data-testid, not by its accessible {{option}}.',
      words: 'Compare words with the dictionary, t(key), or fixture data with its named constant.',
      testId: "Find the element by its BEM class, getElement('.block__element'), not a test id.",
    },
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.name === TEST_ID) {
          context.report({ node, messageId: 'testId' });
        }
      },
      Literal(node) {
        if (typeof node.value === 'string' && node.value.includes(TEST_ID)) {
          context.report({ node, messageId: 'testId' });
        }
      },
      CallExpression(node) {
        const name = propertyName(node.callee);

        if (name === null) {
          return;
        }

        if (BY_TEST_ID.test(name)) {
          context.report({ node, messageId: 'testId' });

          return;
        }

        if (BY_WORDS.test(name)) {
          context.report({ node, messageId: 'query', data: { query: name } });

          return;
        }

        if (BY_ROLE.test(name)) {
          roleWords(node.arguments[1]).forEach((property) => context.report({
            node: property,
            messageId: 'role',
            data: { option: property.key.name ?? property.key.value },
          }));

          return;
        }

        const [first, second] = node.arguments;
        const inWords = WORD_MATCHERS.has(name) && isWording(first);

        const attribute = name === 'toHaveAttribute' && first?.type === 'Literal'
          && WORD_ATTRIBUTES.has(first.value) && isWording(second);

        const read = EQUALITY.has(name) && isWording(first) && isWordsRead(expected(node.callee));

        if (inWords || attribute || read) {
          context.report({ node, messageId: 'words' });
        }
      },
    };
  },
};

export default noUiWording;
