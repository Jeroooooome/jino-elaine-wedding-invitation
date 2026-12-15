# Jino & Elaine wedding invitation

The invitation is a static site with Netlify Functions and Netlify Blobs for
editable invitation content and RSVP storage.

## Set up the private dashboard

1. In Netlify, open the wedding site's **Site configuration → Environment
   variables**.
2. Add `WEDDING_ADMIN_PASSWORD` with a strong, unique password. Do not put this
   password in the repository or share it in a public message.
3. Redeploy the site so the function receives the new environment variable.
4. Open `https://<your-site-domain>/edit` and sign in with that password.

The dashboard's **Edit content** tab updates the public invitation. Its **RSVP
responses** tab shows replies, supports searching and filtering, and exports a
CSV file. Guests submit through the shared invitation's RSVP form. RSVP records
and saved invitation content persist in the site's Netlify Blobs store across
deploys.

The dashboard session is stored in a signed, HTTP-only cookie and expires after
12 hours. Only invitation content is public; guest responses require an
authenticated dashboard session.

## Development

Run `npm install` and `npm run check` to install the pinned Netlify Blobs
dependency and check JavaScript syntax. Netlify Functions and Blobs need to be
tested in a Netlify environment; a static local file server cannot exercise
their persistent storage.
