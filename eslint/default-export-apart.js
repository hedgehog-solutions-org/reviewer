const defaultExportApart = {
  meta: {
    type: 'suggestion',
    fixable: 'code',
    schema: [],
    messages: {
      apart: 'Define it first, then export it by name: `export default {{name}};`.',
      named: 'Give the default export a name, define it first, then `export default <name>;`.',
    },
  },
  create(context) {
    const { sourceCode } = context;

    return {
      ExportDefaultDeclaration(node) {
        const { declaration } = node;

        if (declaration.type === 'Identifier') {
          return;
        }

        const name = declaration.id?.name;
        const declared = ['ClassDeclaration', 'FunctionDeclaration'].includes(declaration.type);

        if (!declared || !name) {
          context.report({ node, messageId: 'named' });

          return;
        }

        context.report({
          node,
          messageId: 'apart',
          data: { name },
          fix: (fixer) => fixer.replaceText(
            node,
            `${sourceCode.getText(declaration)}\n\nexport default ${name};`,
          ),
        });
      },
    };
  },
};

export default defaultExportApart;
