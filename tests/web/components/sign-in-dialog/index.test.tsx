import { useState } from 'preact/hooks';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { SignInField, SignInStep } from '@models/sign-in-model';
import { SignInFormContext } from '@contexts/sign-in/sign-in-form';
import type { SignInForm } from '@contexts/types/sign-in-form';
import SignInDialog from '@components/sign-in-dialog';
import { appState } from '../../support/app-state';
import { allElements, getElement, queryElement } from '../../support/elements';
import renderApp from '../../support/render-app';
import tipOf from '../../support/tips';
import { t } from '../../support/words';

const REPOSITORY = { address: 'https://r.example.org', name: 'Archive' };
const EMAIL = 'o@e';
const CODE = '12';
const NAME = 'Olena';
const FAILURE = 'No such address.';

const formOf = (more: Partial<SignInForm> = {}): SignInForm => ({
  repository: REPOSITORY,
  showAddress: true,
  hasRules: false,
  step: SignInStep.Email,
  busy: false,
  submitting: false,
  error: '',
  email: '',
  code: '',
  name: '',
  consent: false,
  rules: false,
  asksName: false,
  asksConsent: false,
  focus: { field: SignInField.Email, tick: 0 },
  setEmail: vi.fn(),
  setCode: vi.fn(),
  setName: vi.fn(),
  setConsent: vi.fn(),
  setRules: vi.fn(),
  openRules: vi.fn(),
  submit: vi.fn(),
  sendCode: vi.fn(),
  otherAddress: vi.fn(),
  cancel: vi.fn(),
  ...more,
});

const show = (more: Partial<SignInForm> = {}) => {
  const form = formOf(more);

  const view = renderApp(
    <SignInFormContext.Provider value={form}><SignInDialog /></SignInFormContext.Provider>,
    { state: appState() },
  );

  return { form, ...view };
};

describe('<SignInDialog>', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  });

  afterEach(() => vi.restoreAllMocks());

  const dialog = () => getElement('.dialog.sign-in');
  const submit = () => getElement('.sign-in__submit');

  it('pressing the main button of the form, drawn with the page’s styles, sends the step', async () => {
    const { form, user } = show({ email: EMAIL });
    expect(dialog()).toHaveAccessibleName(t('signInTitle'));
    expect(getElement('.dialog__title', dialog()).textContent).toBe(t('signInTitle'));
    const box = dialog().querySelector('form.dialog__box.sign-in__form');
    expect(box?.querySelector('p.sign-in__repository > .sign-in__name')).toBe(getElement('.sign-in__name'));
    expect(getElement('.sign-in__name').textContent).toBe(REPOSITORY.name);
    expect(box?.querySelector('.sign-in__step.sign-in__step--email .sign-in__input--email')).toBe(getElement('.sign-in__input--email'));
    expect(getElement('.sign-in__cancel')).toHaveClass('dialog__button');
    expect(getElement('.sign-in__cancel')).toHaveAccessibleName(t('cancel'));
    expect(getElement('.sign-in__cancel').parentElement).toHaveClass('dialog__buttons');
    expect(box?.contains(submit())).toBe(true);
    expect(submit().parentElement).toHaveClass('dialog__buttons');
    expect(submit()).toHaveClass('dialog__button--primary');
    expect(submit()).toHaveAttribute('type', 'submit');
    await user.click(submit());
    expect(form.submit).toHaveBeenCalledTimes(1);
  });

  it('shows the repository’s address beside its name unless asked not to', () => {
    const { unmount } = show();
    expect(getElement('.sign-in__address').textContent).toBe(REPOSITORY.address);
    unmount();
    show({ showAddress: false });
    expect(queryElement('.sign-in__address')).toBeNull();
  });

  it('on the e-mail step what is typed in the e-mail field is taken as the address, and the button sends the code', async () => {
    const { form, user } = show({ email: EMAIL });
    expect(getElement('.sign-in__input--email')).toHaveAccessibleName(t('signInEmail'));
    expect(getElement('.sign-in__input--email')).toHaveValue(EMAIL);
    expect(getElement('.sign-in__input--email')).not.toHaveAttribute('readonly');
    expect(getElement('.sign-in__step--email .sign-in__hint').textContent).toBe(t('signInEmailHint'));
    expect(queryElement('.sign-in__input--code')).toBeNull();
    expect(submit()).toHaveTextContent(t('signInSendCode'));
    await user.type(getElement('.sign-in__input--email'), 'a');
    expect(form.setEmail).toHaveBeenCalledWith(`${EMAIL}a`);
  });

  it('on the code step the e-mail is fixed, the code is asked, and Send a new code and Use another address do what they say', async () => {
    const { form, user } = show({ step: SignInStep.Code, email: EMAIL, code: CODE });
    expect(getElement('.sign-in__input--email')).toHaveAttribute('readonly');
    expect(queryElement('.sign-in__step--email .sign-in__hint')).toBeNull();
    expect(getElement('.sign-in__input--code')).toHaveAccessibleName(t('signInCode'));
    expect(getElement('.sign-in__input--code')).toHaveValue(CODE);
    expect(getElement('.sign-in__new-code:not(.sign-in__other-address)')).toHaveAccessibleName(t('signInNewCode'));
    expect(getElement('.sign-in__other-address')).toHaveClass('sign-in__new-code');
    expect(getElement('.sign-in__other-address')).toHaveAccessibleName(t('signInOtherAddress'));
    expect(submit()).toHaveTextContent(t('signInSubmit'));
    await user.click(getElement('.sign-in__new-code:not(.sign-in__other-address)'));
    await user.click(getElement('.sign-in__other-address'));
    expect(form.sendCode).toHaveBeenCalledTimes(1);
    expect(form.otherAddress).toHaveBeenCalledTimes(1);
  });

  it('a first sign-in asks for the name and the consent, which are taken as typed and ticked', async () => {
    const { unmount } = show({ step: SignInStep.Code });
    expect(queryElement('.sign-in__input--name')).toBeNull();
    expect(queryElement('.sign-in__checkbox')).toBeNull();
    unmount();

    const { form, user } = show({
      step: SignInStep.Code, asksName: true, asksConsent: true, name: NAME, consent: false,
    });

    expect(getElement('.sign-in__input--name')).toHaveAccessibleName(t('signInName'));
    expect(getElement('.sign-in__input--name')).toHaveValue(NAME);
    expect(getElement('.sign-in__input--name')).toHaveAttribute('maxlength', '80');
    expect(getElement('.sign-in__checkbox')).not.toBeChecked();
    expect(getElement('.sign-in__consent-text').textContent).toBe(t('signInConsent'));
    expect(getElement('.sign-in__checkbox')).toHaveAccessibleName(t('signInConsent'));
    await user.type(getElement('.sign-in__input--name'), 'O');
    await user.click(getElement('.sign-in__checkbox'));
    expect(form.setName).toHaveBeenCalledWith(`${NAME}O`);
    expect(form.setConsent).toHaveBeenCalledWith(true);
  });

  it('a repository without rules shows no link to them and asks for no box', () => {
    show({ step: SignInStep.Code });
    expect(queryElement('.sign-in__rules-link')).toBeNull();
    expect(queryElement('.sign-in__rules')).toBeNull();
  });

  it('a repository with rules shows the link beside its name on both steps', async () => {
    const { form, user, unmount } = show({ hasRules: true });
    const link = getElement('.sign-in__rules-link', getElement('.sign-in__repository'));
    expect(link).toHaveTextContent(t('repositoryRules'));
    expect(tipOf(link)).toBe(t('repositoryRulesTitle'));
    await user.click(link);
    expect(form.openRules).toHaveBeenCalledTimes(1);
    unmount();
    show({ hasRules: true, step: SignInStep.Code });
    expect(getElement('.sign-in__rules-link', getElement('.sign-in__repository'))).toBeVisible();
  });

  it('the rules are asked on the code step with the link beside the box, and not on the e-mail step', async () => {
    const { unmount } = show({ hasRules: true });
    expect(queryElement('.sign-in__rules')).toBeNull();
    unmount();
    const { form, user } = show({ hasRules: true, step: SignInStep.Code });
    const box = getElement('.sign-in__rules-checkbox');
    expect(box).not.toBeChecked();
    expect(box).toHaveAccessibleName(t('signInRulesConfirm', { name: REPOSITORY.name }));
    expect(getElement('.sign-in__rules-link', getElement('.sign-in__rules'))).toBeVisible();
    await user.click(box);
    expect(form.setRules).toHaveBeenCalledWith(true);
    await user.click(getElement('.sign-in__rules-link', getElement('.sign-in__rules')));
    expect(form.openRules).toHaveBeenCalledTimes(1);
    expect(form.setRules).toHaveBeenCalledTimes(1);
  });

  it('rules accepted are shown ticked, and a first sign-in\'s consent box is a box of its own', () => {
    show({
      hasRules: true, step: SignInStep.Code, rules: true, asksConsent: true,
    });

    expect(getElement('.sign-in__rules-checkbox')).toBeChecked();
    expect(getElement('.sign-in__checkbox')).not.toBeChecked();
  });

  it('the focus goes to the rules box when it is asked for', () => {
    show({
      hasRules: true, step: SignInStep.Code, focus: { field: SignInField.Rules, tick: 1 },
    });

    expect(getElement('.sign-in__rules-checkbox')).toHaveFocus();
  });

  it('a consent given is shown ticked', () => {
    show({ step: SignInStep.Code, asksConsent: true, consent: true });
    expect(getElement('.sign-in__checkbox')).toBeChecked();
  });

  it('the error shows only when there is one', () => {
    const { unmount } = show();
    expect(queryElement('.sign-in__error')).toBeNull();
    unmount();
    show({ error: FAILURE });
    expect(getElement('.sign-in__error').textContent).toBe(FAILURE);
  });

  it('Cancel closes the sign-in unanswered', async () => {
    const { form, user } = show();
    await user.click(getElement('.sign-in__cancel'));
    expect(form.cancel).toHaveBeenCalledTimes(1);
  });

  it('while busy the buttons are disabled and Escape does not cancel', async () => {
    const { form, user } = show({ busy: true, step: SignInStep.Code });

    [
      '.sign-in__submit', '.sign-in__new-code:not(.sign-in__other-address)',
      '.sign-in__other-address', '.sign-in__cancel',
    ].forEach((selector) => {
      expect(getElement(selector)).toBeDisabled();
    });

    await user.keyboard('{Escape}');
    expect(form.cancel).not.toHaveBeenCalled();
  });

  it('while busy it says so to who hears the page, and not otherwise', () => {
    const { unmount } = show({ busy: true });
    expect(dialog()).toHaveAttribute('aria-busy', 'true');
    unmount();
    show();
    expect(dialog()).toHaveAttribute('aria-busy', 'false');
  });

  it('while the form is sent its own button shows a spinner beside its words', () => {
    show({ busy: true, submitting: true });
    expect(submit()).toHaveTextContent(t('signInSendCode'));
    expect(getElement('.spinner', submit())).toHaveAttribute('aria-hidden', 'true');
    expect(allElements('.spinner')).toHaveLength(1);
  });

  it('while a new code is sent the spinner is in Send a new code, not in Sign in', () => {
    show({ busy: true, submitting: false, step: SignInStep.Code });
    expect(queryElement('.spinner', getElement('.sign-in__new-code:not(.sign-in__other-address)'))).not.toBeNull();
    expect(queryElement('.spinner', submit())).toBeNull();
  });

  it('shows no spinner while nothing is being sent', () => {
    show({ step: SignInStep.Code });
    expect(queryElement('.spinner')).toBeNull();
  });

  it('Escape closes the sign-in unanswered while nothing is being sent', async () => {
    const { form, user } = show();
    await user.keyboard('{Escape}');
    expect(form.cancel).toHaveBeenCalledTimes(1);
  });

  it('puts the focus on the field the step needs, again each time it is asked', async () => {
    const Asking = () => {
      const [tick, setTick] = useState(1);
      const form = formOf({ step: SignInStep.Code, focus: { field: SignInField.Code, tick } });

      return (
        <SignInFormContext.Provider value={form}>
          <SignInDialog />
          <button type="button" className="probe__again" onClick={() => setTick(tick + 1)}>Again</button>
        </SignInFormContext.Provider>
      );
    };

    const { user } = renderApp(<Asking />, { state: appState() });
    expect(getElement('.sign-in__input--code')).toHaveFocus();
    getElement('.sign-in__input--email').focus();
    await user.click(getElement('.probe__again'));
    expect(getElement('.sign-in__input--code')).toHaveFocus();
  });
});
