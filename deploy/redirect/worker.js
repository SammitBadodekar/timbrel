export default {
  fetch(request) {
    const { pathname, search } = new URL(request.url);
    return Response.redirect(`https://timbrel.de${pathname}${search}`, 301);
  },
};
