// Scenario UI and fixed diagnostics. User-authored package content stays untranslated.
export const scenarioMessages: Record<string, Record<string, string>> = {
  "Scenario packages": {
    "en": "Scenario packages",
    "zh-CN": "场景包",
    "ko": "시나리오 패키지",
    "ja": "シナリオパッケージ",
    "fr": "Paquets de scénarios",
    "es": "Paquetes de escenarios"
  },
  "Share one rule group as reviewable data. Imports are paused and local-only; full workspace backup stays separate.": {
    "en": "Share one rule group as reviewable data. Imports are paused and local-only; full workspace backup stays separate.",
    "zh-CN": "将一个规则组共享为可审查的数据。导入后默认暂停且仅限本地；完整工作区备份仍为独立功能。",
    "ko": "규칙 그룹 하나를 검토 가능한 데이터로 공유합니다. 가져온 그룹은 일시 중지되고 로컬에서만 사용됩니다. 전체 작업 공간 백업은 별도입니다.",
    "ja": "1つのルールグループを確認可能なデータとして共有します。インポート後は一時停止され、ローカルでのみ使用できます。ワークスペース全体のバックアップは別の機能です。",
    "fr": "Partagez un groupe de règles sous forme de données vérifiables. Les imports sont en pause et limités au local ; la sauvegarde complète reste distincte.",
    "es": "Comparte un grupo de reglas como datos revisables. Las importaciones quedan pausadas y limitadas al entorno local; la copia completa sigue siendo independiente."
  },
  "Import scenario": {
    "en": "Import scenario",
    "zh-CN": "导入场景",
    "ko": "시나리오 가져오기",
    "ja": "シナリオをインポート",
    "fr": "Importer un scénario",
    "es": "Importar escenario"
  },
  "Export scenario": {
    "en": "Export scenario",
    "zh-CN": "导出场景",
    "ko": "시나리오 내보내기",
    "ja": "シナリオをエクスポート",
    "fr": "Exporter un scénario",
    "es": "Exportar escenario"
  },
  "Selected rule group": {
    "en": "Selected rule group",
    "zh-CN": "所选规则组",
    "ko": "선택한 규칙 그룹",
    "ja": "選択したルールグループ",
    "fr": "Groupe de règles sélectionné",
    "es": "Grupo de reglas seleccionado"
  },
  "Choose a group": {
    "en": "Choose a group",
    "zh-CN": "选择规则组",
    "ko": "그룹 선택",
    "ja": "グループを選択",
    "fr": "Choisir un groupe",
    "es": "Elegir un grupo"
  },
  "Scenario JSON file": {
    "en": "Scenario JSON file",
    "zh-CN": "场景 JSON 文件",
    "ko": "시나리오 JSON 파일",
    "ja": "シナリオ JSON ファイル",
    "fr": "Fichier JSON du scénario",
    "es": "Archivo JSON del escenario"
  },
  "Original names, URLs, query strings, headers, bodies, ownership and history are never copied. Replace missing content with synthetic data; no automatic PII detector is claimed.": {
    "en": "Original names, URLs, query strings, headers, bodies, ownership and history are never copied. Replace missing content with synthetic data; no automatic PII detector is claimed.",
    "zh-CN": "不会复制原始名称、URL、查询参数、请求或响应头、正文、所有权及历史记录。请用合成数据补齐缺失内容；本功能不声称能自动识别个人信息。",
    "ko": "원래 이름, URL, 쿼리 문자열, 헤더, 본문, 소유권, 기록은 복사하지 않습니다. 빠진 내용은 합성 데이터로 채우세요. 개인정보를 자동 탐지한다고 보장하지 않습니다.",
    "ja": "元の名前、URL、クエリ文字列、ヘッダー、本文、所有権、履歴はコピーしません。不足する内容は合成データで補ってください。個人情報を自動検出する機能ではありません。",
    "fr": "Les noms, URL, paramètres, en-têtes, corps, droits et historiques d’origine ne sont jamais copiés. Remplacez le contenu manquant par des données synthétiques ; aucune détection automatique des données personnelles n’est garantie.",
    "es": "No se copian nombres, URL, consultas, cabeceras, cuerpos, propiedad ni historial originales. Completa lo que falte con datos sintéticos; no se garantiza la detección automática de datos personales."
  },
  "Prepare shared preview": {
    "en": "Prepare shared preview",
    "zh-CN": "准备共享预览",
    "ko": "공유 미리보기 준비",
    "ja": "共有プレビューを作成",
    "fr": "Préparer l’aperçu partagé",
    "es": "Preparar vista previa compartida"
  },
  "Browser requirements": {
    "en": "Browser requirements",
    "zh-CN": "浏览器能力要求",
    "ko": "브라우저 요구 사항",
    "ja": "ブラウザーの要件",
    "fr": "Capacités requises du navigateur",
    "es": "Requisitos del navegador"
  },
  "Loopback only": {
    "en": "Loopback only",
    "zh-CN": "仅限回环地址",
    "ko": "루프백 전용",
    "ja": "ループバックのみ",
    "fr": "Boucle locale uniquement",
    "es": "Solo bucle local"
  },
  "Scenario name": {
    "en": "Scenario name",
    "zh-CN": "场景名称",
    "ko": "시나리오 이름",
    "ja": "シナリオ名",
    "fr": "Nom du scénario",
    "es": "Nombre del escenario"
  },
  "Purpose": {
    "en": "Purpose",
    "zh-CN": "用途",
    "ko": "목적",
    "ja": "目的",
    "fr": "Objectif",
    "es": "Finalidad"
  },
  "Prerequisites": {
    "en": "Prerequisites",
    "zh-CN": "前置条件",
    "ko": "사전 조건",
    "ja": "前提条件",
    "fr": "Prérequis",
    "es": "Requisitos previos"
  },
  "Reproduction steps": {
    "en": "Reproduction steps",
    "zh-CN": "复现步骤",
    "ko": "재현 단계",
    "ja": "再現手順",
    "fr": "Étapes de reproduction",
    "es": "Pasos de reproducción"
  },
  "Expected results": {
    "en": "Expected results",
    "zh-CN": "预期结果",
    "ko": "예상 결과",
    "ja": "期待される結果",
    "fr": "Résultats attendus",
    "es": "Resultados esperados"
  },
  "Only write public instructions here. Arbitrary personal data cannot be detected automatically. Missing bindings remain explicit in the shared file.": {
    "en": "Only write public instructions here. Arbitrary personal data cannot be detected automatically. Missing bindings remain explicit in the shared file.",
    "zh-CN": "这里只填写可公开的说明。任意个人信息无法被完整自动识别。共享文件会明确保留尚未填写的绑定。",
    "ko": "여기에는 공개 가능한 설명만 작성하세요. 모든 개인정보를 자동으로 탐지할 수는 없습니다. 빠진 바인딩은 공유 파일에 명시됩니다.",
    "ja": "ここには公開可能な説明だけを記入してください。任意の個人情報を完全に自動検出することはできません。未設定のバインディングは共有ファイルに明示されます。",
    "fr": "Écrivez uniquement des instructions publiques ici. Les données personnelles arbitraires ne peuvent pas être détectées automatiquement. Les liaisons manquantes restent explicites dans le fichier partagé.",
    "es": "Escribe aquí solo instrucciones públicas. No se pueden detectar automáticamente todos los datos personales. Los enlaces sin completar siguen siendo explícitos en el archivo compartido."
  },
  "Local page origin": {
    "en": "Local page origin",
    "zh-CN": "本地页面源",
    "ko": "로컬 페이지 출처",
    "ja": "ローカルページのオリジン",
    "fr": "Origine de la page locale",
    "es": "Origen de la página local"
  },
  "Exact local request URL": {
    "en": "Exact local request URL",
    "zh-CN": "精确的本地请求 URL",
    "ko": "정확한 로컬 요청 URL",
    "ja": "完全なローカルリクエスト URL",
    "fr": "URL exacte de la requête locale",
    "es": "URL local exacta de la solicitud"
  },
  "Synthetic response body": {
    "en": "Synthetic response body",
    "zh-CN": "合成响应正文",
    "ko": "합성 응답 본문",
    "ja": "合成レスポンス本文",
    "fr": "Corps de réponse synthétique",
    "es": "Cuerpo de respuesta sintético"
  },
  "Synthetic headers JSON": {
    "en": "Synthetic headers JSON",
    "zh-CN": "合成头部 JSON",
    "ko": "합성 헤더 JSON",
    "ja": "合成ヘッダー JSON",
    "fr": "En-têtes synthétiques en JSON",
    "es": "Cabeceras sintéticas en JSON"
  },
  "Header names JSON": {
    "en": "Header names JSON",
    "zh-CN": "头部名称 JSON",
    "ko": "헤더 이름 JSON",
    "ja": "ヘッダー名 JSON",
    "fr": "Noms d’en-têtes en JSON",
    "es": "Nombres de cabeceras en JSON"
  },
  "Shared JSON preview": {
    "en": "Shared JSON preview",
    "zh-CN": "共享 JSON 预览",
    "ko": "공유 JSON 미리보기",
    "ja": "共有 JSON のプレビュー",
    "fr": "Aperçu du JSON partagé",
    "es": "Vista previa del JSON compartido"
  },
  "I reviewed the shared content": {
    "en": "I reviewed the shared content",
    "zh-CN": "我已审查共享内容",
    "ko": "공유 내용을 검토했습니다",
    "ja": "共有内容を確認しました",
    "fr": "J’ai vérifié le contenu partagé",
    "es": "He revisado el contenido compartido"
  },
  "Download scenario": {
    "en": "Download scenario",
    "zh-CN": "下载场景",
    "ko": "시나리오 다운로드",
    "ja": "シナリオをダウンロード",
    "fr": "Télécharger le scénario",
    "es": "Descargar escenario"
  },
  "Preview local changes": {
    "en": "Preview local changes",
    "zh-CN": "预览本地变更",
    "ko": "로컬 변경 사항 미리보기",
    "ja": "ローカル変更をプレビュー",
    "fr": "Prévisualiser les changements locaux",
    "es": "Ver cambios locales"
  },
  "Adds {count} new rules in one paused group. Existing rules and settings are retained.": {
    "en": "Adds {count} new rules in one paused group. Existing rules and settings are retained.",
    "zh-CN": "在一个暂停的新组中添加 {count} 条规则。保留现有规则与设置。",
    "ko": "일시 중지된 새 그룹에 규칙 {count}개를 추가합니다. 기존 규칙과 설정은 유지됩니다.",
    "ja": "一時停止された新しいグループに {count} 件のルールを追加します。既存のルールと設定は保持されます。",
    "fr": "Ajoute {count} nouvelles règles dans un groupe en pause. Les règles et paramètres existants sont conservés.",
    "es": "Añade {count} reglas nuevas en un grupo pausado. Se conservan las reglas y los ajustes existentes."
  },
  "Save paused scenario": {
    "en": "Save paused scenario",
    "zh-CN": "保存为暂停场景",
    "ko": "일시 중지된 시나리오 저장",
    "ja": "一時停止状態で保存",
    "fr": "Enregistrer le scénario en pause",
    "es": "Guardar escenario pausado"
  },
  "New rule mapping": {
    "en": "New rule mapping",
    "zh-CN": "新规则映射",
    "ko": "새 규칙 매핑",
    "ja": "新しいルールの対応関係",
    "fr": "Correspondance des nouvelles règles",
    "es": "Correspondencia de reglas nuevas"
  },
  "Enabled rules affect all matching local tabs. Pausing stops this group; deleting here removes its rules too.": {
    "en": "Enabled rules affect all matching local tabs. Pausing stops this group; deleting here removes its rules too.",
    "zh-CN": "启用的规则影响所有匹配的本地标签页。暂停会停止本组；在此删除也会删除组内规则。",
    "ko": "활성 규칙은 일치하는 모든 로컬 탭에 적용됩니다. 일시 중지하면 이 그룹이 멈추고, 여기서 삭제하면 그룹의 규칙도 삭제됩니다.",
    "ja": "有効なルールは一致するすべてのローカルタブに適用されます。一時停止するとこのグループが停止し、ここで削除するとグループ内のルールも削除されます。",
    "fr": "Les règles actives affectent tous les onglets locaux correspondants. La pause arrête ce groupe ; sa suppression ici retire aussi ses règles.",
    "es": "Las reglas activas afectan a todas las pestañas locales coincidentes. Pausar detiene este grupo; eliminarlo aquí también elimina sus reglas."
  },
  "Enable selected scenario": {
    "en": "Enable selected scenario",
    "zh-CN": "启用所选场景",
    "ko": "선택한 시나리오 활성화",
    "ja": "選択したシナリオを有効化",
    "fr": "Activer le scénario sélectionné",
    "es": "Activar escenario seleccionado"
  },
  "Stop scenario": {
    "en": "Stop scenario",
    "zh-CN": "停止场景",
    "ko": "시나리오 중지",
    "ja": "シナリオを停止",
    "fr": "Arrêter le scénario",
    "es": "Detener escenario"
  },
  "Delete this group and all its rules?": {
    "en": "Delete this group and all its rules?",
    "zh-CN": "删除此组及其全部规则？",
    "ko": "이 그룹과 모든 규칙을 삭제할까요?",
    "ja": "このグループとすべてのルールを削除しますか？",
    "fr": "Supprimer ce groupe et toutes ses règles ?",
    "es": "¿Eliminar este grupo y todas sus reglas?"
  },
  "Delete scenario and rules": {
    "en": "Delete scenario and rules",
    "zh-CN": "删除场景与规则",
    "ko": "시나리오와 규칙 삭제",
    "ja": "シナリオとルールを削除",
    "fr": "Supprimer le scénario et ses règles",
    "es": "Eliminar escenario y reglas"
  },
  "Invalid scenario package. Check version, limits and required fields.": {
    "en": "Invalid scenario package. Check version, limits and required fields.",
    "zh-CN": "场景包无效。请检查版本、限制和必填字段。",
    "ko": "시나리오 패키지가 올바르지 않습니다. 버전, 제한 및 필수 항목을 확인하세요.",
    "ja": "シナリオパッケージが無効です。バージョン、上限、必須項目を確認してください。",
    "fr": "Paquet de scénario invalide. Vérifiez la version, les limites et les champs requis.",
    "es": "Paquete de escenario no válido. Revisa la versión, los límites y los campos obligatorios."
  },
  "Complete every binding with a valid local test value. Wildcards and unresolved placeholders are not allowed.": {
    "en": "Complete every binding with a valid local test value. Wildcards and unresolved placeholders are not allowed.",
    "zh-CN": "请为每个绑定填写有效的本地测试值。不允许通配符或未解析的占位符。",
    "ko": "모든 바인딩에 유효한 로컬 테스트 값을 입력하세요. 와일드카드와 미해결 자리표시자는 허용되지 않습니다.",
    "ja": "すべてのバインディングに有効なローカルテスト値を入力してください。ワイルドカードや未解決のプレースホルダーは使用できません。",
    "fr": "Complétez chaque liaison avec une valeur de test locale valide. Les jokers et les espaces réservés non résolus sont interdits.",
    "es": "Completa cada enlace con un valor válido de prueba local. No se permiten comodines ni marcadores sin resolver."
  },
  "Workspace changed. Preview the scenario again.": {
    "en": "Workspace changed. Preview the scenario again.",
    "zh-CN": "工作区已变化。请重新预览场景。",
    "ko": "작업 공간이 변경되었습니다. 시나리오를 다시 미리 보세요.",
    "ja": "ワークスペースが変更されました。シナリオを再度プレビューしてください。",
    "fr": "L’espace de travail a changé. Prévisualisez à nouveau le scénario.",
    "es": "El espacio de trabajo ha cambiado. Vuelve a previsualizar el escenario."
  },
  "Scenario exceeds the current rule or group limit.": {
    "en": "Scenario exceeds the current rule or group limit.",
    "zh-CN": "场景超出当前规则或分组上限。",
    "ko": "시나리오가 현재 규칙 또는 그룹 제한을 초과합니다.",
    "ja": "シナリオが現在のルール数またはグループ数の上限を超えています。",
    "fr": "Le scénario dépasse la limite actuelle de règles ou de groupes.",
    "es": "El escenario supera el límite actual de reglas o grupos."
  },
  "Scenario operation failed. Reload and inspect the workspace before retrying.": {
    "en": "Scenario operation failed. Reload and inspect the workspace before retrying.",
    "zh-CN": "场景操作失败。请重新加载并检查工作区，然后再重试。",
    "ko": "시나리오 작업에 실패했습니다. 다시 시도하기 전에 새로고침하고 작업 공간을 확인하세요.",
    "ja": "シナリオの操作に失敗しました。再試行する前に再読み込みしてワークスペースを確認してください。",
    "fr": "L’opération sur le scénario a échoué. Rechargez et inspectez l’espace de travail avant de réessayer.",
    "es": "La operación del escenario ha fallado. Recarga e inspecciona el espacio de trabajo antes de volver a intentarlo."
  },
  "Scenario downloaded. Local bindings and original content are not included.": {
    "en": "Scenario downloaded. Local bindings and original content are not included.",
    "zh-CN": "场景已下载，不包含本地绑定值和原始内容。",
    "ko": "시나리오를 다운로드했습니다. 로컬 바인딩과 원본 내용은 포함되지 않습니다.",
    "ja": "シナリオをダウンロードしました。ローカルのバインディング値と元の内容は含まれていません。",
    "fr": "Scénario téléchargé. Les valeurs locales et le contenu d’origine ne sont pas inclus.",
    "es": "Escenario descargado. No se incluyen los valores locales ni el contenido original."
  },
  "Saved as a paused new group. No requests are changed until you explicitly enable it.": {
    "en": "Saved as a paused new group. No requests are changed until you explicitly enable it.",
    "zh-CN": "已保存为暂停的新组。在您显式启用前，不会改变任何请求。",
    "ko": "일시 중지된 새 그룹으로 저장했습니다. 직접 활성화하기 전까지 요청은 변경되지 않습니다.",
    "ja": "一時停止された新しいグループとして保存しました。明示的に有効にするまでリクエストは変更されません。",
    "fr": "Enregistré dans un nouveau groupe en pause. Aucune requête ne change avant votre activation explicite.",
    "es": "Guardado como un grupo nuevo pausado. Ninguna solicitud cambia hasta que lo actives explícitamente."
  },
  "Group and its rules deleted. Other rules are unchanged.": {
    "en": "Group and its rules deleted. Other rules are unchanged.",
    "zh-CN": "已删除分组及其规则，其他规则未改变。",
    "ko": "그룹과 해당 규칙을 삭제했습니다. 다른 규칙은 변경되지 않았습니다.",
    "ja": "グループとそのルールを削除しました。他のルールは変更されていません。",
    "fr": "Le groupe et ses règles ont été supprimés. Les autres règles sont inchangées.",
    "es": "Se han eliminado el grupo y sus reglas. Las demás reglas no han cambiado."
  },
  "Group paused. Verify a fresh upstream response to confirm recovery.": {
    "en": "Group paused. Verify a fresh upstream response to confirm recovery.",
    "zh-CN": "分组已暂停。请取得新的上游响应以确认恢复。",
    "ko": "그룹을 일시 중지했습니다. 새 업스트림 응답으로 복구를 확인하세요.",
    "ja": "グループを一時停止しました。新しい上流レスポンスを取得して復旧を確認してください。",
    "fr": "Groupe en pause. Vérifiez une nouvelle réponse du serveur amont pour confirmer le rétablissement.",
    "es": "Grupo pausado. Comprueba una respuesta nueva del servidor de origen para confirmar la recuperación."
  },
  "Group enabled. Browser preparation is asynchronous; verify the actual response before reporting ready.": {
    "en": "Group enabled. Browser preparation is asynchronous; verify the actual response before reporting ready.",
    "zh-CN": "分组已启用。浏览器准备为异步过程；报告就绪前请验证实际响应。",
    "ko": "그룹을 활성화했습니다. 브라우저 준비는 비동기이므로 준비 완료로 보고하기 전에 실제 응답을 확인하세요.",
    "ja": "グループを有効にしました。ブラウザーの準備は非同期です。準備完了と判断する前に実際のレスポンスを確認してください。",
    "fr": "Groupe activé. La préparation du navigateur est asynchrone ; vérifiez la réponse réelle avant de déclarer le scénario prêt.",
    "es": "Grupo activado. El navegador se prepara de forma asíncrona; comprueba la respuesta real antes de indicar que está listo."
  },
  "This scenario requires Chrome synthetic responses or reasoned network failures. Firefox would contact upstream and preserve status or only cancel. Use an explicitly documented local server fixture instead.": {
    "en": "This scenario requires Chrome synthetic responses or reasoned network failures. Firefox would contact upstream and preserve status or only cancel. Use an explicitly documented local server fixture instead.",
    "zh-CN": "此场景需要 Chrome 的合成响应或带具体原因的网络失败。Firefox 会访问上游并保留状态码，或只能取消请求。请改用文档明确说明的本地服务器测试样例。",
    "ko": "이 시나리오는 Chrome의 합성 응답 또는 사유가 지정된 네트워크 실패가 필요합니다. Firefox는 업스트림에 접속하고 상태를 유지하거나 요청을 취소만 합니다. 명시적으로 문서화된 로컬 서버 테스트 픽스처를 사용하세요.",
    "ja": "このシナリオには Chrome の合成レスポンスまたは理由付きネットワークエラーが必要です。Firefox は上流に接続してステータスを保持するか、リクエストをキャンセルするだけです。明示的に文書化されたローカルサーバーのテスト用フィクスチャを使用してください。",
    "fr": "Ce scénario nécessite les réponses synthétiques de Chrome ou des erreurs réseau avec motif. Firefox contacterait le serveur amont et conserverait le statut, ou annulerait seulement la requête. Utilisez plutôt un serveur de test local explicitement documenté.",
    "es": "Este escenario requiere respuestas sintéticas de Chrome o fallos de red con motivo específico. Firefox contactaría con el servidor de origen y conservaría el estado, o solo cancelaría la solicitud. Usa en su lugar un servidor local de pruebas documentado explícitamente."
  },
  "Shared synthetic default": {
    "en": "Shared synthetic default",
    "zh-CN": "共享的合成默认值",
    "ko": "공유할 합성 기본값",
    "ja": "共有する合成デフォルト値",
    "fr": "Valeur synthétique partagée par défaut",
    "es": "Valor sintético predeterminado compartido"
  },
  "Optional defaults must be newly authored synthetic data. Original content is never prefilled. Headers allow Content-Type, Cache-Control and non-sensitive X- names only; bodies are JSON or plain text for Fetch/XHR.": {
    "en": "Optional defaults must be newly authored synthetic data. Original content is never prefilled. Headers allow Content-Type, Cache-Control and non-sensitive X- names only; bodies are JSON or plain text for Fetch/XHR.",
    "zh-CN": "可选默认值必须是新编写的合成数据，绝不预填原始内容。头部仅允许 Content-Type、Cache-Control 和不敏感的 X- 名称；正文仅用于 Fetch/XHR 的 JSON 或纯文本。",
    "ko": "선택적 기본값은 새로 작성한 합성 데이터여야 합니다. 원본 내용은 미리 채우지 않습니다. 헤더는 Content-Type, Cache-Control 및 민감하지 않은 X- 이름만 허용하며, 본문은 Fetch/XHR용 JSON 또는 일반 텍스트입니다.",
    "ja": "任意のデフォルト値には新しく作成した合成データを使用してください。元の内容は事前入力しません。ヘッダーは Content-Type、Cache-Control、機密性のない X- 名のみ使用でき、本文は Fetch/XHR 用の JSON またはプレーンテキストです。",
    "fr": "Les valeurs facultatives doivent être des données synthétiques nouvellement rédigées. Le contenu d’origine n’est jamais prérempli. Seuls Content-Type, Cache-Control et les noms X- non sensibles sont autorisés ; les corps sont du JSON ou du texte brut pour Fetch/XHR.",
    "es": "Los valores opcionales deben ser datos sintéticos redactados de nuevo. Nunca se rellena el contenido original. Las cabeceras solo permiten Content-Type, Cache-Control y nombres X- no sensibles; los cuerpos son JSON o texto plano para Fetch/XHR."
  },
  "Scenario downloaded. Original content and local addresses are not included.": {
    "en": "Scenario downloaded. Original content and local addresses are not included.",
    "zh-CN": "场景已下载，不包含原始内容和本地地址。",
    "ko": "시나리오를 다운로드했습니다. 원본 내용과 로컬 주소는 포함되지 않습니다.",
    "ja": "シナリオをダウンロードしました。元の内容とローカルアドレスは含まれていません。",
    "fr": "Scénario téléchargé. Le contenu d’origine et les adresses locales ne sont pas inclus.",
    "es": "Escenario descargado. No se incluyen el contenido original ni las direcciones locales."
  },
  "Scenario scope uses loopback origins only. Wildcards are not allowed.": {
    "en": "Scenario scope uses loopback origins only. Wildcards are not allowed.",
    "zh-CN": "场景作用域仅使用回环地址的页面源。不允许通配符。",
    "ko": "시나리오 범위에는 루프백 출처만 사용할 수 있습니다. 와일드카드는 허용되지 않습니다.",
    "ja": "シナリオのスコープにはループバックのオリジンのみ使用できます。ワイルドカードは使用できません。",
    "fr": "La portée du scénario utilise uniquement des origines de boucle locale. Les jokers sont interdits.",
    "es": "El ámbito del escenario solo usa orígenes de bucle local. No se permiten comodines."
  },
  "Scenario URLs are exact and case-sensitive. Wildcards are not allowed.": {
    "en": "Scenario URLs are exact and case-sensitive. Wildcards are not allowed.",
    "zh-CN": "场景 URL 为精确匹配，且区分大小写。不允许通配符。",
    "ko": "시나리오 URL은 정확히 일치해야 하며 대소문자를 구분합니다. 와일드카드는 허용되지 않습니다.",
    "ja": "シナリオの URL は完全一致で、大文字と小文字を区別します。ワイルドカードは使用できません。",
    "fr": "Les URL du scénario sont exactes et sensibles à la casse. Les jokers sont interdits.",
    "es": "Las URL del escenario son exactas y distinguen entre mayúsculas y minúsculas. No se permiten comodines."
  },
  "Saved scenarios": { "en": "Saved scenarios", "zh-CN": "已保存的场景", "ko": "저장된 시나리오", "ja": "保存済みシナリオ", "fr": "Scénarios enregistrés", "es": "Escenarios guardados" },
};
