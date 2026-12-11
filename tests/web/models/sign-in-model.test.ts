import { describe, expect, it } from 'vitest';
import {
  Complaint, SignInField, checkSignIn, signInRequest,
} from '@models/sign-in-model';

const typed = {
  email: ' o@example.org ', code: ' 123456 ', name: ' Olena ', consent: false,
};

const none = { name: false, consent: false };

describe('SignInModel', () => {
  describe('checkSignIn', () => {
    it('an empty code asks for the code field and says nothing', () => {
      expect(checkSignIn({ ...typed, code: '  ' }, none)).toEqual({ field: SignInField.Code, complaint: null });
    });

    it('a name that is asked for and empty complains and points at the name', () => {
      expect(checkSignIn({ ...typed, name: ' ' }, { name: true, consent: false })).toEqual({
        field: SignInField.Name, complaint: Complaint.NameMissing,
      });
    });

    it('a consent that is asked for and not ticked complains and points at the box', () => {
      expect(checkSignIn(typed, { name: false, consent: true })).toEqual({
        field: SignInField.Consent, complaint: Complaint.ConsentMissing,
      });
    });

    it('a name that is not asked for may stay empty', () => {
      expect(checkSignIn({ ...typed, name: '' }, none)).toBeNull();
    });

    it('everything asked for and given passes', () => {
      expect(checkSignIn({ ...typed, consent: true }, { name: true, consent: true })).toBeNull();
    });
  });

  describe('signInRequest', () => {
    it('sends the trimmed e-mail and code, and no name or consent when none is asked for', () => {
      expect(signInRequest('https://r.example.org', typed, none)).toEqual({
        repository: 'https://r.example.org', email: 'o@example.org', code: '123456',
      });
    });

    it('adds the trimmed name when it is asked for and consent true when it is asked for', () => {
      expect(signInRequest('r', { ...typed, consent: true }, { name: true, consent: true })).toEqual({
        repository: 'r', email: 'o@example.org', code: '123456', name: 'Olena', consent: true,
      });
    });
  });
});
