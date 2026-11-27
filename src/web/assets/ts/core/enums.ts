// Values from outside the code (the server, a <select>, a data attribute) are taken into an
// enum here, once, and compared as enum members after.
export default class Enums {
  // The member of `members` whose value is `value`, or undefined.
  static parse<E extends string | number>(
    members: Readonly<Record<string, E | string>>,
    value: unknown,
  ): E | undefined {
    return Object.values(members).find((member): member is E => member === value);
  }
}
