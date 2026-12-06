const bookPath = (id: string, route = ''): string => {
  const book = `/api/books/${encodeURIComponent(id)}`;

  return route === '' ? book : `${book}/${route}`;
};

export default bookPath;
