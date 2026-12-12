import { describe, expect, it } from 'vitest';
import {
  Complaint, SignInField, checkSignIn, signInRequest,
} from '@models/sign-in-model';

const typed = {
  email: ' o@example.org ', code: ' 123456 ', name: ' Olena ', consent: false, rules: false,
};

const none = { name: false, consent: false, rules: false };

describe('SignInModel', () => {
  describe('checkSignIn', () => {
    it('an empty code asks for the code field and says nothing', () => {
      expect(checkSignIn({ ...typed, code: '  ' }, none)).toEqual({ field: SignInField.Code, complaint: null });
    });

    it('a name that is asked for and empty complains and points at the name', () => {
      expect(checkSignIn({ ...typed, name: ' ' }, { ...none, name: true })).toEqual({
        field: SignInField.Name, complaint: Complaint.NameMissing,
      });
    });

    it('a consent that is asked for and not ticked complains and points at the box', () => {
      expect(checkSignIn(typed, { ...none, consent: true })).toEqual({
        field: SignInField.Consent, complaint: Complaint.ConsentMissing,
      });
    });

    it('rules that are asked for and not ticked complain and point at their box', () => {
      expect(checkSignIn(typed, { ...none, rules: true })).toEqual({
        field: SignInField.Rules, complaint: Complaint.RulesMissing,
      });
    });

    it('the rules are asked before the name and the consent of a first sign-in', () => {
      expect(checkSignIn({ ...typed, name: '' }, { name: true, consent: true, rules: true })).toEqual({
        field: SignInField.Rules, complaint: Complaint.RulesMissing,
      });
    });

    it('rules not asked for need no tick', () => {
      expect(checkSignIn({ ...typed, rules: false }, none)).toBeNull();
    });

    it('a name that is not asked for may stay empty', () => {
      expect(checkSignIn({ ...typed, name: '' }, none)).toBeNull();
    });

    it('everything asked for and given passes', () => {
      const given = { ...typed, consent: true, rules: true };

      expect(checkSignIn(given, { name: true, consent: true, rules: true })).toBeNull();
    });
  });

  describe('signInRequest', () => {
    it('sends the trimmed e-mail and code, and no name, consent or rules when none is asked for', () => {
      expect(signInRequest('https://r.example.org', typed, none)).toEqual({
        repository: 'https://r.example.org', email: 'o@example.org', code: '123456',
      });
    });

    it('adds the trimmed name when it is asked for and consent true when it is asked for', () => {
      const given = { ...typed, consent: true };

      expect(signInRequest('r', given, { ...none, name: true, consent: true })).toEqual({
        repository: 'r', email: 'o@example.org', code: '123456', name: 'Olena', consent: true,
      });
    });

    it('adds rules true when the rules are asked for', () => {
      expect(signInRequest('r', { ...typed, rules: true }, { ...none, rules: true })).toEqual({
        repository: 'r', email: 'o@example.org', code: '123456', rules: true,
      });
    });
  });
});
