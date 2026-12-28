# Publicando quizzes no GitHub Pages

Quizzes cadastrados no site ficam somente no IndexedDB do navegador atual; não há exportação pela lista de quizzes. Para publicar um quiz, crie manualmente um arquivo JSON compatível e:

1. Adicione o arquivo JSON a esta pasta.
2. Inclua o nome do arquivo na lista `quizzes` de `index.json`.
3. Envie os dois arquivos ao GitHub. Após a publicação do Pages, o quiz aparecerá para todos.

Os quizzes listados em `index.json` são conteúdo público e somente leitura na hospedagem. Edições feitas pelo site ficam locais; para publicá-las, atualize manualmente o arquivo JSON correspondente no repositório.

O painel **Admin** permite revisar os quizzes carregados neste navegador e alternar sua disponibilidade. A senha inicial é `12345678`; altere-a pelo próprio painel. A senha e os estados são armazenados somente no navegador atual, sem autenticação real ou sincronização entre usuários. Essa proteção não deve ser usada para dados confidenciais.

Para retirar quizzes da listagem pública do GitHub Pages, entre no painel Admin, inative os quizzes desejados e baixe o manifesto de ativos. Substitua `index.json` pelo arquivo baixado e publique a alteração no repositório. O manifesto contém apenas quizzes já publicados; quizzes cadastrados localmente ainda precisam ser exportados, adicionados a esta pasta e incluídos no manifesto. Para arquivos JSON que contêm vários quizzes, o manifesto pode usar `{ "fileName": "pacote.json", "quizIds": ["id-ativo"] }` para listar somente alguns deles. Os IDs correspondem ao campo `"id"` do quiz; se ele não existir, use o índice do quiz no pacote, começando em `0`. Os JSONs publicados continuam acessíveis diretamente por URL, mesmo quando removidos do manifesto.

O carregador aceita um quiz JSON individual no formato do aplicativo ou um pacote com `"schemaVersion": 1` e uma lista `"quizzes"`. Nesse pacote, cada pergunta usa `"text"`, `"options"` (quatro opções) e `"correctIndex"` (índice da resposta correta). O botão **Importar JSON** também aceita esse formato para carregar o pacote manualmente no navegador, inclusive quando a página é aberta como arquivo local.

Um quiz também pode definir `"timeLimitSeconds"` como `0`, `10` ou `15`. O valor `0` desativa o cronômetro; se o campo não existir em um quiz antigo, o padrão será 10 segundos.
