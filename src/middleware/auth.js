export function requireAuth(req, res, next) {
if (!req.session.user || !req.session.token) return res.redirect('/login');
res.locals.user = req.session.user; // for views
next();
}


export function requireRole(...roles) {
return (req, res, next) => {
const user = req.session.user;
if (!user) return res.redirect('/login');
if (!roles.includes(user.role)) return res.status(403).send('Forbidden');
next();
};
}