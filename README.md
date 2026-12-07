# 知偶録 — 一文字穴埋め

遊ぶたび、知らない知識に出会う。日本語版Wikipediaからプレイごとにランダムに選んだ10記事のタイトルを使う一文字穴埋めゲームです。自由入力と4択から選べます。自由入力では実在する別の記事や通常の記事へのリダイレクトも正解になります。

## ローカル起動

リポジトリのルートで次を実行し、ブラウザで [localhost:8000](http://localhost:8000/) を開きます。

```sh
python -m http.server 8000
```

HTML、CSS、JavaScript、MediaWiki Action API、LocalStorageで動作します。依存関係のインストールとビルドは不要です。Wiki APIへのネットワーク接続と、Unicodeの書記素分割をサポートする現行ブラウザが必要です。

## 公開と更新

ロリポップ！デプロイナウでフレームワークに `static`、出力ディレクトリに `.` を選びます。`index.html` はルートに置き、インストール・ビルドコマンドは空にします。

[公式CLIスキル](https://deploy.lolipop.jp/skills/lolipop-cli.md)に従い、認証後に対象を確認してデプロイします。初回は `lolipop deploy --name wikigame --framework static`、既存プロジェクトの更新では `lolipop deploy --project <ID>` を使います。

[GitHub連携](https://deploy.lolipop.jp/docs/integrations/github)を設定する場合は、管理画面でこのリポジトリの `main` を選びます。連携後は `main` へのpushで自動デプロイされます。

## 記事テキストと履歴

記事概要は日本語版Wikipediaの記事冒頭の抜粋です。画面に原典へのリンクと [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ja) を掲載します。履歴は利用ブラウザのLocalStorageに保存します。WikipediaおよびWikimedia Foundationの公式サービスではありません。
