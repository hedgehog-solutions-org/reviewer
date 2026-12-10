const DESCRIBE = 'describe';
const CASES = new Set(['it', 'test']);
// A component as it is used, `<RepositoriesPanel>`; a hook or a function, `useDelay()`; a class or
// an object by its name, `HistoryApi`.
const UNDER_TEST = /^(?:<[A-Z][A-Za-z0-9]*>|[A-Za-z_$][A-Za-z0-9_$]*(?:\(\))?)$/;

// The name a call is made by: `describe`, `describe.skip`, `describe.each([...])` and `it` alike.
const calleeName = (callee) => {
  if (callee.type === 'Identifier') {
    return callee.name;
  }

  if (callee.type === 'MemberExpression') {
    return calleeName(callee.object);
  }

  if (callee.type === 'CallExpression') {
    return calleeName(callee.callee);
  }

  return null;
};

const isEach = (callee) => callee.type === 'CallExpression'
  || (callee.type === 'MemberExpression' && isEach(callee.object));

const nameOf = (argument) => {
  if (argument?.type === 'Literal' && typeof argument.value === 'string') {
    return argument.value;
  }

  if (argument?.type === 'TemplateLiteral' && argument.expressions.length === 0) {
    return argument.quasis[0].value.cooked;
  }

  return null;
};

const describeUnderTest = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      none: 'A test file has one top-level describe, named after the thing under test.',
      many: 'A test file has one top-level describe: nest this one inside it.',
      outside: 'Every case is inside the one top-level describe.',
      name: 'Name the top-level describe after the thing under test as it is used: '
        + '`<Component>`, `hook()` or `function()`, or `Class`/`object`.',
    },
  },
  create(context) {
    return {
      Program(program) {
        const calls = program.body
          .filter((statement) => statement.type === 'ExpressionStatement'
            && statement.expression.type === 'CallExpression')
          .map((statement) => statement.expression);

        const describes = calls.filter((call) => calleeName(call.callee) === DESCRIBE);

        calls.filter((call) => CASES.has(calleeName(call.callee)))
          .forEach((call) => context.report({ node: call, messageId: 'outside' }));

        if (describes.length === 0) {
          context.report({ node: program, messageId: 'none' });

          return;
        }

        describes.slice(1).forEach((call) => context.report({ node: call, messageId: 'many' }));
        const [first] = describes;
        const name = nameOf(first.arguments[0]);

        if (isEach(first.callee) || name === null || !UNDER_TEST.test(name)) {
          context.report({ node: first.arguments[0] ?? first, messageId: 'name' });
        }
      },
    };
  },
};

export default describeUnderTest;
