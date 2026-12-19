import { describe, expect, it } from 'vitest';
import {
  Complaint, SignInField, checkSignIn, signInRequest,
} from '@models/sign-in-model';

const typed = {
  email: ' o@example.org ', code: ' 123456 ', name: ' Olena ', rules: false,
};

describe('SignInModel', () => {
  describe('checkSignIn', () => {
    it('an empty code asks for the code field and says nothing', () => {
      expect(checkSignIn({ ...typed, code: '  ' }, false)).toEqual({ field: SignInField.Code, complaint: null });
    });

    it('a sign-in that is not a first one needs no tick: signing in is agreeing to the rules', () => {
      expect(checkSignIn(typed, false)).toBeNull();
    });

    it('a first sign-in with an empty name complains and points at the name', () => {
      expect(checkSignIn({ ...typed, name: ' ' }, true)).toEqual({
        field: SignInField.Name, complaint: Complaint.NameMissing,
      });
    });

    it('a first sign-in without its tick complains and points at the box, after the name', () => {
      expect(checkSignIn(typed, true)).toEqual({
        field: SignInField.Rules, complaint: Complaint.RulesMissing,
      });

      expect(checkSignIn({ ...typed, name: '' }, true)?.field).toBe(SignInField.Name);
    });

    it('a name that is not asked for may stay empty', () => {
      expect(checkSignIn({ ...typed, name: '' }, false)).toBeNull();
    });

    it('everything asked for and given passes', () => {
      expect(checkSignIn({ ...typed, rules: true }, true)).toBeNull();
    });
  });

  describe('signInRequest', () => {
    it('sends the trimmed e-mail and code and rules true, without a name unless it is a first sign-in', () => {
      expect(signInRequest('https://r.example.org', typed, false)).toEqual({
        repository: 'https://r.example.org', email: 'o@example.org', code: '123456', rules: true,
      });
    });

    it('a first sign-in sends the trimmed name', () => {
      expect(signInRequest('r', typed, true)).toEqual({
        repository: 'r', email: 'o@example.org', code: '123456', name: 'Olena', rules: true,
      });
    });
  });
});
