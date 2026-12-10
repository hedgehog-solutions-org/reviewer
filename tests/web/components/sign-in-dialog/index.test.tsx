import { screen } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { SignInField, SignInStep } from '@models/sign-in-model';
import { SignInFormContext } from '@contexts/sign-in/sign-in-form';
import type { SignInForm } from '@contexts/types/sign-in-form';
import SignInDialog from '@components/sign-in-dialog';
import { atHome } from '../../support/app-state';
import renderApp from '../../support/render-app';

const formOf = (more: Partial<SignInForm> = {}): SignInForm => ({
  repository: { address: 'https://r.example.org', name: 'Archive' },
  showAddress: true,
  step: SignInStep.Email,
  busy: false,
  submitting: false,
  error: '',
  email: '',
  code: '',
  name: '',
  consent: false,
  asksName: false,
  asksConsent: false,
  focus: { field: SignInField.Email, tick: 0 },
  setEmail: vi.fn(),
  setCode: vi.fn(),
  setName: vi.fn(),
  setConsent: vi.fn(),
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
    { state: atHome() },
  );

  return { form, ...view };
};

describe('SignInDialog', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  });

  afterEach(() => vi.restoreAllMocks());

  it('is a form naming the repository, with its step and its buttons, drawn with the page’s styles', () => {
    show();
    const dialog = screen.getByRole('dialog', { name: 'Sign in' });
    expect(dialog).toHaveClass('dialog', 'sign-in');
    const form = dialog.querySelector('form.dialog__box.sign-in__form');
    expect(form?.querySelector('p.sign-in__repository > .sign-in__name')).toHaveTextContent('Archive');
    expect(form?.querySelector('.sign-in__step.sign-in__step--email .sign-in__input--email')).not.toBeNull();
    expect(form?.querySelector('.dialog__buttons > .sign-in__cancel.dialog__button')).not.toBeNull();
    expect(form?.querySelector('.dialog__buttons > .sign-in__submit.dialog__button--primary[type=submit]')).not.toBeNull();
  });

  it('shows the repository’s address beside its name unless asked not to', () => {
    const { unmount } = show();
    expect(screen.getByText('https://r.example.org')).toHaveClass('sign-in__address');
    unmount();
    show({ showAddress: false });
    expect(screen.queryByText('https://r.example.org')).toBeNull();
  });

  it('on the e-mail step shows the e-mail field, its hint, and a button that sends the code', () => {
    show({ email: 'o@e' });
    expect(screen.getByLabelText('E-mail address')).toHaveValue('o@e');
    expect(screen.getByLabelText('E-mail address')).not.toHaveAttribute('readonly');
    expect(screen.getByText('A code to sign in with will be sent to this address.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send code' })).toHaveAttribute('type', 'submit');
    expect(screen.queryByLabelText('Code from the e-mail')).toBeNull();
  });

  it('what is typed in the e-mail field is taken as the address', async () => {
    const { form, user } = show();
    await user.type(screen.getByLabelText('E-mail address'), 'a');
    expect(form.setEmail).toHaveBeenCalledWith('a');
  });

  it('on the code step the e-mail is read-only without its hint and the code field and links show', () => {
    show({ step: SignInStep.Code, email: 'o@e', code: '12' });
    expect(screen.getByLabelText('E-mail address')).toHaveAttribute('readonly');
    expect(screen.queryByText('A code to sign in with will be sent to this address.')).toBeNull();
    expect(screen.getByLabelText('Code from the e-mail')).toHaveValue('12');
    expect(screen.getByRole('button', { name: 'Send a new code' })).toHaveClass('sign-in__new-code');
    expect(screen.getByRole('button', { name: 'Use another address' })).toHaveClass('sign-in__new-code', 'sign-in__other-address');
    expect(screen.getByRole('button', { name: 'Sign in' })).toHaveAttribute('type', 'submit');
  });

  it('Send a new code and Use another address do what they say', async () => {
    const { form, user } = show({ step: SignInStep.Code });
    await user.click(screen.getByRole('button', { name: 'Send a new code' }));
    await user.click(screen.getByRole('button', { name: 'Use another address' }));
    expect(form.sendCode).toHaveBeenCalledTimes(1);
    expect(form.otherAddress).toHaveBeenCalledTimes(1);
  });

  it('the name and the consent show only when a first sign-in asks for them', () => {
    const { unmount } = show({ step: SignInStep.Code });
    expect(screen.queryByLabelText('Your name, as others will see it')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    unmount();

    show({
      step: SignInStep.Code, asksName: true, asksConsent: true, name: 'Olena', consent: true,
    });

    expect(screen.getByLabelText('Your name, as others will see it')).toHaveValue('Olena');
    expect(screen.getByLabelText('Your name, as others will see it')).toHaveAttribute('maxlength', '80');
    expect(screen.getByRole('checkbox')).toBeChecked();
    expect(screen.getByText(/I understand that my name, with my e-mail address/)).toHaveClass('sign-in__consent-text');
  });

  it('the name typed and the consent ticked are taken', async () => {
    const { form, user } = show({ step: SignInStep.Code, asksName: true, asksConsent: true });
    await user.type(screen.getByLabelText('Your name, as others will see it'), 'O');
    await user.click(screen.getByRole('checkbox'));
    expect(form.setName).toHaveBeenCalledWith('O');
    expect(form.setConsent).toHaveBeenCalledWith(true);
  });

  it('the error shows only when there is one', () => {
    const { unmount } = show();
    expect(document.querySelector('.sign-in__error')).toBeNull();
    unmount();
    show({ error: 'No such address.' });
    expect(screen.getByText('No such address.')).toHaveClass('sign-in__error');
  });

  it('pressing the main button sends the step, and the page stays', async () => {
    const { form, user } = show({ email: 'o@e' });
    await user.click(screen.getByRole('button', { name: 'Send code' }));
    expect(form.submit).toHaveBeenCalledTimes(1);
  });

  it('Cancel closes the sign-in unanswered', async () => {
    const { form, user } = show();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(form.cancel).toHaveBeenCalledTimes(1);
  });

  it('while busy the buttons are disabled and Escape does not cancel', async () => {
    const { form, user } = show({ busy: true, step: SignInStep.Code });

    ['Sign in', 'Send a new code', 'Use another address', 'Cancel'].forEach((name) => {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    });

    await user.keyboard('{Escape}');
    expect(form.cancel).not.toHaveBeenCalled();
  });

  it('while busy it says so to who hears the page, and not otherwise', () => {
    const { unmount } = show({ busy: true });
    expect(screen.getByRole('dialog', { name: 'Sign in' })).toHaveAttribute('aria-busy', 'true');
    unmount();
    show();
    expect(screen.getByRole('dialog', { name: 'Sign in' })).toHaveAttribute('aria-busy', 'false');
  });

  it('while the form is sent its own button shows a spinner beside its words', () => {
    show({ busy: true, submitting: true });
    const send = screen.getByRole('button', { name: 'Send code' });
    expect(send.querySelector('.spinner')).toHaveAttribute('aria-hidden', 'true');
    expect(document.querySelectorAll('.spinner')).toHaveLength(1);
  });

  it('while a new code is sent the spinner is in Send a new code, not in Sign in', () => {
    show({ busy: true, submitting: false, step: SignInStep.Code });
    expect(screen.getByRole('button', { name: 'Send a new code' }).querySelector('.spinner')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Sign in' }).querySelector('.spinner')).toBeNull();
  });

  it('shows no spinner while nothing is being sent', () => {
    show({ step: SignInStep.Code });
    expect(document.querySelector('.spinner')).toBeNull();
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
          <button type="button" onClick={() => setTick(tick + 1)}>Again</button>
        </SignInFormContext.Provider>
      );
    };

    const { user } = renderApp(<Asking />, { state: atHome() });
    expect(screen.getByLabelText('Code from the e-mail')).toHaveFocus();
    screen.getByLabelText('E-mail address').focus();
    await user.click(screen.getByRole('button', { name: 'Again' }));
    expect(screen.getByLabelText('Code from the e-mail')).toHaveFocus();
  });
});
