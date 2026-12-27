/* Contact details for the whole site. Forms open a ready-to-send email to this address.
   If email is emptied, the site drops back to sample mode: requests go to the sample dispatch board
   in the visitor's own browser, and every confirmation says so. Nothing is sent to anyone. */
const CONFIG={
  email:'talktoadventurefuel@gmail.com',
  phone:'586-257-6518',
  /* The database. Both values are safe to publish: the database itself decides who sees what.
     Empty means requests open an email and /app/ shows the sample. */
  db:{url:'',key:''}
};
