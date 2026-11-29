/* Client-side navigation guard, matching existing unencrypted site role gate.
   Public static files are not confidential; server-side encryption is separate. */
(function(){
  try {
    const access=JSON.parse(sessionStorage.getItem('centurion_accesso')||'null');
    if(access&&access.livello===1)return;
  }catch(e){}
  document.documentElement.hidden=true;
  location.replace('../index.html');
})();
