/* eslint-disable no-template-curly-in-string -- the code under test is written as strings */
import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';
import noUiWording from '../../eslint/no-ui-wording.js';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022, sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const words = (code) => ({ code, errors: [{ messageId: 'words' }] });
const query = (code) => ({ code, errors: [{ messageId: 'query' }] });
const role = (code) => ({ code, errors: [{ messageId: 'role' }] });
const testId = (code) => ({ code, errors: [{ messageId: 'testId' }] });

tester.run('no-ui-wording', noUiWording, {
  valid: [
    "getElement('.recent__forget');",
    "allElements('.repositories__item', panel);",
    'const probe = <button type="button" className="probe__open">open</button>;',
    "screen.getByRole('dialog');",
    "screen.getByRole('checkbox', { checked: true });",
    "expect(status).toHaveTextContent(t('repositoriesLoading'));",
    'expect(title).toHaveTextContent(BOOK_TITLE);',
    "expect(status).toHaveTextContent('');",
    "expect(progress).toHaveTextContent('0 / 3');",
    'expect(line).toHaveTextContent(`${ARCHIVE} · ${YEAR}`);',
    'expect(count).toHaveTextContent(/^\\d+$/);',
    'expect(count).not.toHaveTextContent(`${n} ↓`);',
    "expect(input).toHaveValue('https://r.example.org');",
    "expect(link).toHaveAttribute('href', '/books');",
    "expect(chip).toHaveAttribute('aria-label', t('markSpoken', { mark, detail }));",
    "expect(tipOf(chip)).toBe(t('lineCopied'));",
    "expect(tipOf(chip)).toBe('');",
    "expect(document.title).toBe('Reviewer');",
    "expect(http.calls[0].path).toBe('/api/open');",
    'expect(item.textContent).toBe(FOLDER.name);',
  ],
  invalid: [
    testId("screen.getByTestId('recent-folder-forget');"),
    testId("within(row).queryAllByTestId('repository-row');"),
    testId('const probe = <button type="button" data-testid="open">open</button>;'),
    testId("document.querySelector('[data-testid=\"open\"]');"),
    testId("expect(button).toHaveAttribute('data-testid', 'open');"),
    query("screen.getByText('Loading…');"),
    query("screen.getByText(t('loading'));"),
    query("within(row).queryByLabelText('E-mail address');"),
    query('getAllByPlaceholderText(/https/);'),
    query("screen.findByTitle('Close');"),
    query("screen.getByAltText('logo');"),
    query("screen.getByDisplayValue('1946');"),
    role("screen.getByRole('button', { name: 'Settings' });"),
    role("screen.getAllByRole('button', { name: /^Remove/ });"),
    role("screen.getByRole('button', { name });"),
    role("screen.queryByRole('img', { description: 'x' });"),
    words("expect(status).toHaveTextContent('Loading…');"),
    words('expect(status).not.toHaveTextContent(`${n} new`);'),
    words('expect(status).toHaveTextContent(/Loading/);'),
    words('expect(status).toHaveTextContent(/^\\d+ records$/);'),
    words('expect(count).toHaveTextContent(`${n} records`);'),
    words("expect(button).toHaveAccessibleName('Close');"),
    words("expect(button).toHaveAccessibleDescription('Send');"),
    words("expect(button).toHaveAttribute('aria-label', 'Close');"),
    words("expect(button).toHaveAttribute('data-tip', 'Copied');"),
    words("expect(tipOf(chip)).toBe('Copied');"),
    words("expect(tipOf(chip)).not.toBe('Copied');"),
    words("expect(row.textContent).toBe('Тема');"),
    words("expect(row?.textContent).toContain('Births');"),
  ],
});
