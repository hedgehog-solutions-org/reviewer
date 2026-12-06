const ESLINT_DIRECTIVE = /^eslint(?:-disable(?:-next-line|-line)?|-enable)?\b/;
const TS_DIRECTIVE = /^@ts-(?:expect-error|ignore|nocheck|check)\b/;
const WHY = /^ WHY: \S/;

const whyComments = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      onlyWhy: 'The only comment allowed is a single line: // WHY: <reason>.',
      oneLine: 'A reason is one line: join this WHY to the one above or drop it.',
    },
  },
  create(context) {
    return {
      Program() {
        const comments = context.sourceCode.getAllComments();

        comments.forEach((comment, index) => {
          const text = comment.value.trim();

          if (ESLINT_DIRECTIVE.test(text) || TS_DIRECTIVE.test(text)) {
            return;
          }

          if (comment.type === 'Line' && comment.value.startsWith('/')) {
            return;
          }

          if (comment.type !== 'Line' || !WHY.test(comment.value)) {
            context.report({ loc: comment.loc, messageId: 'onlyWhy' });

            return;
          }

          const previous = comments[index - 1];

          if (
            previous && previous.type === 'Line' && WHY.test(previous.value)
            && previous.loc.end.line === comment.loc.start.line - 1
          ) {
            context.report({ loc: comment.loc, messageId: 'oneLine' });
          }
        });
      },
    };
  },
};

export default whyComments;
