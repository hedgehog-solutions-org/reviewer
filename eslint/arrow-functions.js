const OWN_BINDINGS = 'ThisExpression, MetaProperty[meta.name="new"], Identifier[name="arguments"]';

const isLoneTypeParameter = (typeParameters) => (
  typeParameters.params.length === 1
  && !typeParameters.params[0].constraint
  && !typeParameters.params[0].default
);

const arrowFunctions = {
  meta: {
    type: 'suggestion',
    fixable: 'code',
    schema: [],
    messages: {
      arrow: 'Write `{{name}}` as an arrow function held in a const.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    const isTsx = /\.[cm]?[jt]sx$/.test(context.filename);
    const functions = [];

    const signatureOf = (node) => {
      const start = node.typeParameters ?? sourceCode.getTokenAfter(node.id);
      const signature = sourceCode.text.slice(start.range[0], node.body.range[0]).trimEnd();

      if (!node.typeParameters || !isTsx || !isLoneTypeParameter(node.typeParameters)) {
        return signature;
      }

      const end = node.typeParameters.range[1] - start.range[0] - 1;

      return `${signature.slice(0, end)},${signature.slice(end)}`;
    };

    const isConstructed = (node) => {
      const [variable] = sourceCode.getDeclaredVariables(node);

      return Boolean(variable?.references.some(({ identifier }) => (
        identifier.parent.type === 'NewExpression' && identifier.parent.callee === identifier
      )));
    };

    const isSafeToFix = (node) => {
      const [variable] = sourceCode.getDeclaredVariables(node);

      if (!variable || variable.defs.length !== 1) {
        return false;
      }

      return variable.references.every((reference) => (
        reference.identifier.range[0] > node.range[1] || (
          reference.identifier.range[0] > node.body.range[0] && !reference.isWrite()
        )
      ));
    };

    const fixOf = (node) => (fixer) => {
      const { name } = node.id;

      const arrow = `const ${name} = ${node.async ? 'async ' : ''}${signatureOf(node)} => `
        + `${sourceCode.getText(node.body)};`;

      if (node.parent.type !== 'ExportDefaultDeclaration') {
        return fixer.replaceText(node, arrow);
      }

      return fixer.replaceText(node.parent, `${arrow}\n\nexport default ${name};`);
    };

    const enter = (node) => {
      functions.push({ node, ownBindings: false });
    };

    const exit = () => {
      functions.pop();
    };

    return {
      FunctionDeclaration: enter,
      FunctionExpression: enter,
      'FunctionExpression:exit': exit,
      [OWN_BINDINGS]() {
        const current = functions.at(-1);

        if (current) {
          current.ownBindings = true;
        }
      },
      'FunctionDeclaration:exit': (node) => {
        const { ownBindings } = functions.pop();

        if (!node.id || !node.body || node.generator || ownBindings || isConstructed(node)) {
          return;
        }

        context.report({
          node: node.id,
          messageId: 'arrow',
          data: { name: node.id.name },
          fix: isSafeToFix(node) ? fixOf(node) : null,
        });
      },
    };
  },
};

export default arrowFunctions;
