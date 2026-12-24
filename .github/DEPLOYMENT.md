# Automatic deployment

Every push to `main` is checked on GitHub (the website must build, the API must start on an empty database).
If both pass, the API is updated first and then the website. Pull requests are only checked.
You can also start it by hand: GitHub > Actions > Repairo Moto CI/CD > Run workflow.

Files: `.github/workflows/deploy.yml` (the pipeline) and `.github/deploy.sh` (what runs on the server).

## What happens on the server

1. Only if the dependencies changed (and on the first run), packages are installed in a separate folder while the live API keeps running.
2. The API runs straight from `/root/Repairo-Moto/server` (it is not copied to `/var/www`). That folder gets the new code
   and pm2 restarts `repairo-moto` (a few seconds offline).
   If it does not answer at `/api/health`, the previous code is put back and the website is not changed.
3. `/var/www/repairomoto.in` gets the new website. If the site does not show it, the previous one is put back.

`.env`, `uploads/` and `private_uploads/` on the server are never changed. To change `.env`, edit it on the server
and run `pm2 restart repairo-moto`. Do not run `git pull` or build on the server any more: the pipeline does it.

## One-time setup

Run these in PowerShell on your computer. Replace `SERVER_IP`.

1. Create a key used only for this deployment, and allow it on the server:

   ```powershell
   ssh-keygen -t ed25519 -f "$HOME\.ssh\repairo_deploy" -C "github-repairo-moto" -N '""'
   Get-Content "$HOME\.ssh\repairo_deploy.pub" | ssh root@SERVER_IP "cat >> ~/.ssh/authorized_keys"
   ssh -i "$HOME\.ssh\repairo_deploy" -o IdentitiesOnly=yes root@SERVER_IP "echo key works"
   ```

2. On GitHub open the repository > Settings > Secrets and variables > Actions, and add these repository secrets
   (update them if they already exist):

   | Name | Value |
   |---|---|
   | `DEPLOY_HOST` | the server's IP address |
   | `DEPLOY_USER` | `root` (the user that runs pm2) |
   | `DEPLOY_SSH_KEY` | `Get-Content "$HOME\.ssh\repairo_deploy" -Raw \| Set-Clipboard`, then paste |
   | `DEPLOY_KNOWN_HOSTS` | `ssh-keygen -F SERVER_IP \| Select-String -NotMatch '^#' \| Set-Clipboard`, then paste |

   The private key gives full access to the server. Never commit it or send it to anyone.

## Going back to the previous version

Undo the bad commit and push: `git revert <commit>`, then `git push`. The pipeline deploys the older code again.
The previous version is also kept on the server in the `.deploy` folder inside the API folder.
