class Enums {
  static parse<E extends string | number>(
    members: Readonly<Record<string, E | string>>,
    value: unknown,
  ): E | undefined {
    return Object.values(members).find((member): member is E => member === value);
  }
}

export default Enums;
